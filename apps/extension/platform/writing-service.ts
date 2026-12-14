import {
  ProviderError,
  WRITING_PROMPT_VERSION,
  buildWritingRequest,
  parseGrammarIssues,
  parseRewrite,
  type AiProvider,
  type EnglishVariety,
  type ProviderConfig,
  type WritingAction,
} from "@clearwrite/core";
import type { WritingData } from "./messages";

const CACHE_LIMIT = 30;
const COOLDOWN_MS = 60_000;

export interface WritingJob {
  /** Scopes cancellation: one tab cannot cancel another's request. */
  owner: string;
  requestId: string;
  action: WritingAction;
  text: string;
  editorId: string;
  revision: number;
  custom?: string | undefined;
  variety: EnglishVariety;
  config: ProviderConfig;
  automatic?: boolean | undefined;
  /** False keeps the result out of the in-memory cache (incognito). */
  remember: boolean;
  /** Receives a rewrite as it arrives. Grammar results are not streamed. */
  onText?: ((text: string) => void) | undefined;
}

interface Answer {
  text: string;
  model: string;
}

interface Shared {
  controller: AbortController;
  waiters: number;
  listeners: Set<(text: string) => void>;
  result: Promise<Answer>;
}

const cancelled = () => new ProviderError("cancelled", "Request cancelled.");

export class WritingService {
  private readonly cache = new Map<string, Answer>();
  private readonly shared = new Map<string, Shared>();
  private readonly running = new Map<string, AbortController>();
  private cooldownUntil = 0;

  constructor(
    private readonly providerFor: (
      id: ProviderConfig["provider"],
    ) => AiProvider | undefined,
    private readonly reserveRequest: (dailyLimit: number) => Promise<void>,
    private readonly now: () => number = Date.now,
  ) {}

  async run(job: WritingJob): Promise<WritingData> {
    const started = this.now();
    if (job.automatic && this.now() < this.cooldownUntil)
      throw new ProviderError(
        "rate_limited",
        "Automatic checks are paused after a rate limit. They resume shortly.",
      );
    const interpret = (raw: string): WritingData => {
      if (job.action === "grammar")
        return {
          suggestions: parseGrammarIssues(
            raw,
            job.text,
            job.editorId,
            job.revision,
          ),
        };
      return { ...parseRewrite(raw, job.text) };
    };
    const key = JSON.stringify([
      WRITING_PROMPT_VERSION,
      job.action,
      job.config.modelId,
      job.config.freeOnly,
      job.variety,
      job.custom ?? "",
      job.text,
    ]);
    const hit = this.cache.get(key);
    const meta = (model: string, cached: boolean) => ({
      model,
      ms: Math.max(0, this.now() - started),
      cached,
    });
    if (hit !== undefined)
      return { ...interpret(hit.text), meta: meta(hit.model, true) };

    const slot = `${job.owner}\n${job.requestId}`;
    const controller = new AbortController();
    this.running.set(slot, controller);
    const shared = this.shared.get(key) ?? this.start(key, job);
    shared.waiters++;
    if (job.onText) shared.listeners.add(job.onText);
    try {
      const answer = await Promise.race([
        shared.result,
        new Promise<never>((_resolve, reject) => {
          if (controller.signal.aborted) reject(cancelled());
          controller.signal.addEventListener("abort", () =>
            reject(cancelled()),
          );
        }),
      ]);
      // Interpreting first means unreadable output is never cached.
      const data = interpret(answer.text);
      if (job.remember) {
        this.cache.set(key, answer);
        if (this.cache.size > CACHE_LIMIT)
          this.cache.delete(this.cache.keys().next().value!);
      }
      return { ...data, meta: meta(answer.model, false) };
    } finally {
      this.running.delete(slot);
      if (job.onText) shared.listeners.delete(job.onText);
      // The network request stops only when nobody is waiting for it.
      if (--shared.waiters === 0) {
        shared.controller.abort();
        if (this.shared.get(key) === shared) this.shared.delete(key);
      }
    }
  }

  private start(key: string, job: WritingJob): Shared {
    const controller = new AbortController();
    const listeners = new Set<(text: string) => void>();
    const stream = job.onText && job.action !== "grammar";
    const result = (async () => {
      await this.reserveRequest(job.config.dailyRequestBudget);
      if (controller.signal.aborted) throw cancelled();
      const request = buildWritingRequest({
        action: job.action,
        text: job.text,
        modelId: job.config.modelId,
        freeOnly: job.config.freeOnly,
        custom: job.custom,
        variety: job.variety,
        timeoutMs: job.config.timeoutMs,
      });
      const provider = this.providerFor(job.config.provider);
      if (!provider)
        throw new ProviderError(
          "unknown",
          "The selected provider is unavailable.",
        );
      try {
        const response = await provider.generate(
          request,
          controller.signal,
          stream
            ? (text) => listeners.forEach((listener) => listener(text))
            : undefined,
        );
        return { text: response.text, model: response.modelId };
      } catch (error) {
        if (error instanceof ProviderError && error.code === "rate_limited")
          this.cooldownUntil = this.now() + COOLDOWN_MS;
        throw error;
      }
    })();
    result.catch(() => undefined);
    const shared = { controller, waiters: 0, listeners, result };
    this.shared.set(key, shared);
    return shared;
  }

  cancel(owner: string, requestId: string): void {
    this.running.get(`${owner}\n${requestId}`)?.abort();
  }

  cancelAll(): void {
    for (const controller of this.running.values()) controller.abort();
  }

  reset(): void {
    this.cancelAll();
    this.cache.clear();
    this.cooldownUntil = 0;
  }
}
