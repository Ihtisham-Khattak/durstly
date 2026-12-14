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
const CATALOG_TTL_MS = 60 * 60_000;
const MAX_OUTPUT_CHARS = 50_000;
/** Request fields that only tune the answer, dropped if a model rejects them. */
const OPTIONAL_FIELDS = ["response_format", "reasoning", "provider"];

const ModelSchema = z.object({
  id: z.string().min(1),
  name: z.string().nullish(),
  description: z.string().nullish(),
  context_length: z.number().nullish(),
  pricing: z.object({ prompt: z.string(), completion: z.string() }),
  supported_parameters: z.array(z.string()).nullish(),
  reasoning: z
    .object({
      supported_efforts: z.array(z.string()).nullish(),
      mandatory: z.boolean().nullish(),
    })
    .nullish()
    .catch(undefined),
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
const ChunkSchema = z.object({
  model: z.string().optional(),
  error: z.object({ code: z.coerce.number().catch(0) }).nullish(),
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullish(),
        delta: z.object({ content: z.string().nullish() }).nullish(),
      }),
    )
    .nullish(),
  usage: CompletionSchema.shape.usage,
});
const CatalogSchema = z.object({
  fetchedAt: z.number(),
  models: z.array(ModelMetadataSchema).min(1),
});
/** Keeps the model list across service worker restarts. */
export interface CatalogStore {
  load(): Promise<unknown>;
  save(catalog: z.infer<typeof CatalogSchema>): Promise<void>;
}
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

function parseChunk(data: string): z.infer<typeof ChunkSchema> {
  try {
    return ChunkSchema.parse(JSON.parse(data));
  } catch {
    throw invalidResponse("stream");
  }
}

/** Reads server-sent events into the shape of a non-streamed completion. */
async function readStream(
  body: ReadableStream<Uint8Array>,
  onText: (text: string) => void,
): Promise<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let content = "";
  let finish: string | undefined;
  let model: string | undefined;
  let usage: z.infer<typeof ChunkSchema>["usage"];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      const lines = pending.split("\n");
      pending = done ? "" : lines.pop()!;
      for (const line of lines) {
        // Lines starting with ":" are keep-alive comments.
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") continue;
        const chunk = parseChunk(data);
        if (chunk.error) throw errorForStatus(chunk.error.code);
        model = chunk.model ?? model;
        usage = chunk.usage ?? usage;
        const choice = chunk.choices?.[0];
        finish = choice?.finish_reason ?? finish;
        if (!choice?.delta?.content) continue;
        content += choice.delta.content;
        if (content.length > MAX_OUTPUT_CHARS) throw invalidResponse("stream");
        onText(content);
      }
      if (done) break;
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
  // Without a finish reason the text may be partial, so it is never used.
  if (!finish)
    throw new ProviderError(
      "network",
      "The answer was cut off before it finished. Try again.",
      true,
    );
  return {
    model,
    usage,
    choices: [{ finish_reason: finish, message: { content } }],
  };
}

/** The least "thinking" a model allows: rewriting needs little of it. */
function reasoningFor(model: ModelMetadata): { effort: string } | undefined {
  // The router reports no options; models ignore fields they do not know.
  if (model.id === FREE_ROUTER_ID) return { effort: "low" };
  const info = model.reasoning;
  if (info?.efforts === undefined) return undefined;
  const effort = ["none", "minimal", "low"].find(
    (item) =>
      !(item === "none" && info.mandatory) &&
      (info.efforts === null || info.efforts?.includes(item)),
  );
  return effort ? { effort } : undefined;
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
    ...(model.reasoning
      ? {
          reasoning: {
            mandatory: model.reasoning.mandatory ?? false,
            ...(model.reasoning.supported_efforts !== undefined
              ? { efforts: model.reasoning.supported_efforts }
              : {}),
          },
        }
      : {}),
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
    private readonly store?: CatalogStore,
  ) {}

  private async requestJson(
    path: string,
    init: { method: "GET" | "POST"; body?: string },
    caller?: AbortSignal,
    timeoutMs = this.defaultTimeoutMs,
    onText?: (text: string) => void,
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
        body =
          onText &&
          response.body &&
          response.headers.get("Content-Type")?.includes("text/event-stream")
            ? await readStream(response.body, onText)
            : await response.json();
      } catch (error) {
        throwIfAborted();
        if (error instanceof ProviderError) throw error;
        throw invalidResponse("response");
      }
      // Failures after processing starts arrive with status 200.
      const failure = ErrorEnvelopeSchema.safeParse(body);
      if (failure.success) throw errorForStatus(failure.data.error.code);
      return body;
    }
  }

  async listModels(
    signal?: AbortSignal,
    maxAgeMs = CATALOG_TTL_MS,
  ): Promise<ModelMetadata[]> {
    const fresh = () =>
      this.catalog.length > 0 && Date.now() - this.catalogFetchedAt < maxAgeMs;
    if (!fresh() && this.store) {
      const saved = CatalogSchema.safeParse(
        await this.store.load().catch(() => undefined),
      );
      if (saved.success && saved.data.fetchedAt > this.catalogFetchedAt) {
        this.catalog = saved.data.models;
        this.catalogFetchedAt = saved.data.fetchedAt;
      }
    }
    if (fresh()) return this.catalog;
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
    // Saving is only a speed-up: a failure must not fail the request.
    await this.store
      ?.save({ fetchedAt: this.catalogFetchedAt, models })
      .catch(() => undefined);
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

  async generate(
    request: GenerationRequest,
    signal?: AbortSignal,
    onText?: (text: string) => void,
  ) {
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
      stream: Boolean(onText),
    };
    if (validated.jsonMode && selected.capabilities.structuredOutput)
      body.response_format = { type: "json_object" };
    const reasoning = reasoningFor(selected);
    if (reasoning) body.reasoning = reasoning;
    // Only where it costs nothing: for paid models it could pick a dearer host.
    if (selected.free) body.provider = { sort: "latency" };
    const send = () =>
      this.requestJson(
        "/chat/completions",
        { method: "POST", body: JSON.stringify(body) },
        signal,
        validated.timeoutMs,
        onText,
      );
    let raw: unknown;
    try {
      raw = await send();
    } catch (error) {
      const rejectedOption =
        error instanceof ProviderError &&
        error.code === "unsupported_capability" &&
        OPTIONAL_FIELDS.some((field) => field in body);
      if (!rejectedOption) throw error;
      for (const field of OPTIONAL_FIELDS) delete body[field];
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
