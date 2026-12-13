import {
  GenerationRequestSchema,
  GenerationResponseSchema,
  ModelMetadataSchema,
  ProviderError,
  type AiProvider,
  type GenerationRequest,
  type ModelMetadata,
} from "@clearwrite/core";
import { z } from "zod";

const BASE = "https://openrouter.ai/api/v1";
/** OpenRouter's router over free models. It has no ":free" suffix. */
export const FREE_ROUTER_ID = "openrouter/free";
const MAX_ATTEMPTS = 3;
const MAX_RETRY_DELAY_MS = 8_000;
const CATALOG_TTL_MS = 10 * 60_000;

const ModelSchema = z.object({
  id: z.string().min(1),
  name: z.string().nullish(),
  description: z.string().nullish(),
  context_length: z.number().nullish(),
  pricing: z.object({ prompt: z.string(), completion: z.string() }),
  supported_parameters: z.array(z.string()).nullish(),
  architecture: z
    .object({
      input_modalities: z.array(z.string()).nullish(),
      output_modalities: z.array(z.string()).nullish(),
    })
    .nullish(),
});
const ModelListSchema = z.object({ data: z.array(z.unknown()) });
const ErrorSchema = z.object({ code: z.coerce.number() });
const ErrorEnvelopeSchema = z.object({ error: ErrorSchema });
const CompletionSchema = z.object({
  model: z.string().optional(),
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullish(),
        error: ErrorSchema.nullish(),
        message: z.object({ content: z.unknown().optional() }).nullish(),
      }),
    )
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number().optional(),
      completion_tokens: z.number().optional(),
    })
    .nullish(),
});
const KeySchema = z.object({
  data: z.object({
    label: z.string().nullish(),
    // null means the key has no spending limit.
    limit_remaining: z.number().nullish(),
  }),
});

const invalidResponse = (what: string) =>
  new ProviderError(
    "invalid_response",
    `OpenRouter returned an invalid ${what}.`,
  );

function errorForStatus(status: number): ProviderError {
  switch (status) {
    case 401:
      return new ProviderError(
        "invalid_key",
        "OpenRouter rejected this API key. Check or replace it in Settings.",
      );
    case 402:
      return new ProviderError(
        "insufficient_credits",
        "The OpenRouter account or key has insufficient credits.",
      );
    case 403:
      return new ProviderError(
        "request_blocked",
        "OpenRouter blocked this request (moderation, guardrail or key permissions).",
      );
    case 404:
      return new ProviderError(
        "model_unavailable",
        "The selected model is unavailable. Choose another in Settings.",
      );
    case 408:
    case 504:
      return new ProviderError(
        "timeout",
        "The model took too long to respond. Try again.",
        true,
      );
    case 413:
      return new ProviderError(
        "unsupported_capability",
        "The text is too long for this model. Select a shorter passage.",
      );
    case 429:
      return new ProviderError(
        "rate_limited",
        "OpenRouter rate limit reached. Free models also have daily limits. Try again later.",
        true,
      );
    case 400:
    case 422:
      return new ProviderError(
        "unsupported_capability",
        "The selected model does not support this request.",
      );
    case 502:
    case 503:
      return new ProviderError(
        "model_unavailable",
        "No provider is serving this model right now. Try again or choose another model.",
        true,
      );
    default:
      return new ProviderError(
        "unknown",
        `OpenRouter returned an error (${status}).`,
      );
  }
}

/** Returns undefined when retrying is pointless. */
function retryDelay(response: Response, attempt: number): number | undefined {
  if (![429, 502, 503].includes(response.status)) return undefined;
  const header = response.headers.get("Retry-After");
  if (header === null) return 300 * 2 ** attempt;
  const delay = Number(header) * 1000;
  return Number.isFinite(delay) && delay <= MAX_RETRY_DELAY_MS
    ? Math.max(0, delay)
    : undefined;
}

function wait(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason as Error);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, milliseconds);
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });
}

function toModel(raw: unknown): ModelMetadata | undefined {
  const parsed = ModelSchema.safeParse(raw);
  if (!parsed.success) return undefined;
  const model = parsed.data;
  const zeroPriced =
    Number(model.pricing.prompt) === 0 &&
    Number(model.pricing.completion) === 0;
  return ModelMetadataSchema.parse({
    id: model.id,
    name: model.name || model.id,
    ...(model.description
      ? { description: model.description.slice(0, 500) }
      : {}),
    contextLength: Math.max(0, Math.trunc(model.context_length ?? 0)),
    promptPrice: model.pricing.prompt,
    completionPrice: model.pricing.completion,
    free:
      zeroPriced && (model.id.endsWith(":free") || model.id === FREE_ROUTER_ID),
    capabilities: {
      structuredOutput:
        model.supported_parameters?.includes("response_format") ?? false,
      streaming: model.supported_parameters?.includes("stream") ?? false,
      textInput: model.architecture?.input_modalities?.includes("text") ?? true,
    },
  });
}

export class OpenRouterProvider implements AiProvider {
  readonly id = "openrouter" as const;
  private catalog: ModelMetadata[] = [];
  private catalogFetchedAt = 0;
  constructor(
    private readonly getKey: () => Promise<string | undefined>,
    // Wrapped so fetch is never invoked with this object as its receiver,
    // which browsers reject with "Illegal invocation".
    private readonly fetcher: typeof fetch = (input, init) =>
      fetch(input, init),
    private readonly defaultTimeoutMs = 45_000,
  ) {}

  private async requestJson(
    path: string,
    init: { method: "GET" | "POST"; body?: string },
    caller?: AbortSignal,
    timeoutMs = this.defaultTimeoutMs,
  ): Promise<unknown> {
    const key = await this.getKey();
    if (!key)
      throw new ProviderError(
        "invalid_key",
        "Add an OpenRouter API key in Settings.",
      );
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = caller ? AbortSignal.any([caller, timeout]) : timeout;
    const throwIfAborted = () => {
      if (caller?.aborted)
        throw new ProviderError("cancelled", "Request cancelled.");
      if (timeout.aborted)
        throw new ProviderError(
          "timeout",
          "OpenRouter did not respond before the timeout.",
          true,
        );
    };
    const pause = async (milliseconds: number) => {
      try {
        await wait(milliseconds, signal);
      } catch {
        throwIfAborted();
      }
    };
    const send = this.fetcher;
    for (let attempt = 0; ; attempt++) {
      throwIfAborted();
      const canRetry = attempt < MAX_ATTEMPTS - 1;
      let response: Response;
      try {
        response = await send(`${BASE}${path}`, {
          ...init,
          signal,
          credentials: "omit",
          referrerPolicy: "no-referrer",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
          },
        });
      } catch {
        throwIfAborted();
        // A lost POST may already have been processed (and billed): no resend.
        if (init.method === "GET" && canRetry) {
          await pause(300 * 2 ** attempt);
          continue;
        }
        throw new ProviderError(
          "network",
          "Could not reach OpenRouter. Check your connection.",
          true,
        );
      }
      if (!response.ok) {
        const delay = retryDelay(response, attempt);
        if (canRetry && delay !== undefined) {
          await pause(delay);
          continue;
        }
        throw errorForStatus(response.status);
      }
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throwIfAborted();
        throw invalidResponse("response");
      }
      // Failures after processing starts arrive with status 200.
      const failure = ErrorEnvelopeSchema.safeParse(body);
      if (failure.success) throw errorForStatus(failure.data.error.code);
      return body;
    }
  }

  async listModels(signal?: AbortSignal): Promise<ModelMetadata[]> {
    if (
      this.catalog.length &&
      Date.now() - this.catalogFetchedAt < CATALOG_TTL_MS
    )
      return this.catalog;
    const parsed = ModelListSchema.safeParse(
      await this.requestJson(
        "/models?output_modalities=text",
        { method: "GET" },
        signal,
      ),
    );
    if (!parsed.success) throw invalidResponse("model list");
    // One unexpected entry must not hide the whole catalog.
    const models = parsed.data.data.flatMap((item) => toModel(item) ?? []);
    if (!models.length) throw invalidResponse("model list");
    this.catalog = models;
    this.catalogFetchedAt = Date.now();
    return models;
  }

  async testConnection(
    signal?: AbortSignal,
  ): Promise<{ label?: string; remainingCredits?: number }> {
    const parsed = KeySchema.safeParse(
      await this.requestJson("/key", { method: "GET" }, signal),
    );
    if (!parsed.success) throw invalidResponse("account response");
    const { label, limit_remaining: remaining } = parsed.data.data;
    return {
      ...(label ? { label } : {}),
      ...(typeof remaining === "number" ? { remainingCredits: remaining } : {}),
    };
  }

  async generate(request: GenerationRequest, signal?: AbortSignal) {
    const validated = GenerationRequestSchema.parse(request);
    const selected = (await this.listModels(signal)).find(
      (item) => item.id === validated.modelId,
    );
    if (!selected)
      throw new ProviderError(
        "model_unavailable",
        "The selected model is not currently available. Choose another in Settings.",
      );
    if (validated.freeOnly && !selected.free)
      throw new ProviderError(
        "model_unavailable",
        "Free-only mode blocked this model because it is not currently listed as free.",
      );
    if (!selected.capabilities.textInput)
      throw new ProviderError(
        "unsupported_capability",
        "The selected model does not accept text input.",
      );
    const body: Record<string, unknown> = {
      model: validated.modelId,
      messages: [
        { role: "system", content: validated.system },
        { role: "user", content: validated.prompt },
      ],
      max_tokens: validated.maxOutputTokens,
      temperature: validated.temperature,
      stream: false,
    };
    if (validated.jsonMode && selected.capabilities.structuredOutput)
      body.response_format = { type: "json_object" };
    const send = () =>
      this.requestJson(
        "/chat/completions",
        { method: "POST", body: JSON.stringify(body) },
        signal,
        validated.timeoutMs,
      );
    let raw: unknown;
    try {
      raw = await send();
    } catch (error) {
      const rejectedFormat =
        error instanceof ProviderError &&
        error.code === "unsupported_capability" &&
        "response_format" in body;
      if (!rejectedFormat) throw error;
      delete body.response_format;
      raw = await send();
    }
    const parsed = CompletionSchema.safeParse(raw);
    if (!parsed.success) throw invalidResponse("completion response");
    const choice = parsed.data.choices[0]!;
    if (choice.error) throw errorForStatus(choice.error.code);
    if (choice.finish_reason === "length")
      throw new ProviderError(
        "truncated",
        "The model ran out of output space before finishing. Try a shorter selection or another model.",
      );
    if (choice.finish_reason === "content_filter") throw errorForStatus(403);
    const content = choice.message?.content;
    if (choice.finish_reason === "error" || typeof content !== "string")
      throw new ProviderError(
        "invalid_response",
        "The selected model returned an empty or unsupported response.",
      );
    const usage = parsed.data.usage;
    return GenerationResponseSchema.parse({
      text: content,
      modelId: parsed.data.model ?? validated.modelId,
      ...(usage
        ? {
            usage: {
              promptTokens: usage.prompt_tokens,
              completionTokens: usage.completion_tokens,
            },
          }
        : {}),
    });
  }
}
