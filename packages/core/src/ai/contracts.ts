import { z } from "zod";

export const ProviderIdSchema = z.enum(["openrouter"]);
export const ProviderConfigSchema = z.object({
  provider: ProviderIdSchema,
  modelId: z.string().max(200),
  freeOnly: z.boolean().default(true),
  automaticChecking: z.boolean().default(false),
  cloudConsentAt: z.number().int().positive().optional(),
  timeoutMs: z.number().int().min(5_000).max(120_000).default(45_000),
  dailyRequestBudget: z.number().int().min(0).max(500).default(30),
  autoCheckDebounceMs: z.number().int().min(1_000).max(10_000).default(2_000),
  minimumParagraphLength: z.number().int().min(40).max(2_000).default(100),
});
export type ProviderConfig = z.infer<typeof ProviderConfigSchema>;
export const ModelMetadataSchema = z
  .object({
    id: z.string().min(1),
    name: z.string(),
    description: z.string().optional(),
    contextLength: z.number().int().nonnegative(),
    promptPrice: z.string(),
    completionPrice: z.string(),
    /** Set by the adapter: true only when this entry can never incur a charge. */
    free: z.boolean(),
    capabilities: z.object({
      structuredOutput: z.boolean(),
      streaming: z.boolean(),
      textInput: z.boolean(),
    }),
    /** Present for models that "think" before answering. */
    reasoning: z
      .object({
        mandatory: z.boolean(),
        /** null accepts any effort; absent means effort cannot be chosen. */
        efforts: z.array(z.string()).nullable().optional(),
      })
      .optional(),
  })
  .strict();
export type ModelMetadata = z.infer<typeof ModelMetadataSchema>;
export const GenerationRequestSchema = z.object({
  modelId: z.string().min(1),
  system: z.string().max(20_000),
  prompt: z.string().min(1).max(40_000),
  maxOutputTokens: z.number().int().min(32).max(8_000).default(1_500),
  temperature: z.number().min(0).max(1).default(0.2),
  jsonMode: z.boolean().default(false),
  freeOnly: z.boolean().default(true),
  timeoutMs: z.number().int().min(5_000).max(120_000).default(45_000),
});
/** Input form: fields with schema defaults may be omitted. */
export type GenerationRequest = z.input<typeof GenerationRequestSchema>;
export const GenerationResponseSchema = z.object({
  text: z.string().max(50_000),
  modelId: z.string(),
  usage: z
    .object({
      promptTokens: z.number().optional(),
      completionTokens: z.number().optional(),
    })
    .optional(),
});
export type GenerationResponse = z.infer<typeof GenerationResponseSchema>;
export interface AiProvider {
  readonly id: z.infer<typeof ProviderIdSchema>;
  /** maxAgeMs 0 downloads the list again. */
  listModels(signal?: AbortSignal, maxAgeMs?: number): Promise<ModelMetadata[]>;
  testConnection(
    signal?: AbortSignal,
  ): Promise<{ label?: string; remainingCredits?: number }>;
  /** With onText the answer is streamed: each call holds all text so far. */
  generate(
    request: GenerationRequest,
    signal?: AbortSignal,
    onText?: (text: string) => void,
  ): Promise<GenerationResponse>;
}
export type ProviderErrorCode =
  | "invalid_key"
  | "insufficient_credits"
  | "request_blocked"
  | "truncated"
  | "rate_limited"
  | "model_unavailable"
  | "network"
  | "timeout"
  | "cancelled"
  | "invalid_response"
  | "unsupported_capability"
  | "budget_exceeded"
  | "unknown";
export class ProviderError extends Error {
  constructor(
    readonly code: ProviderErrorCode,
    message: string,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}
export const ProviderRegistry = new Map<string, AiProvider>();
export function registerProvider(provider: AiProvider): void {
  ProviderRegistry.set(provider.id, provider);
}
