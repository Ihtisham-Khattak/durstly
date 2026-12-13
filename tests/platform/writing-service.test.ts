import { describe, expect, it, vi } from "vitest";
import {
  ProviderError,
  type AiProvider,
  type GenerationRequest,
} from "../../packages/core/src";
import {
  WritingService,
  type WritingJob,
} from "../../apps/extension/platform/writing-service";

const job = (extra: Partial<WritingJob> = {}): WritingJob => ({
  owner: "1",
  requestId: "a",
  action: "rephrase",
  text: "Original text.",
  editorId: "e",
  revision: 1,
  variety: "en-US",
  remember: true,
  config: {
    provider: "openrouter",
    modelId: "m",
    freeOnly: true,
    automaticChecking: true,
    timeoutMs: 45_000,
    dailyRequestBudget: 2,
    autoCheckDebounceMs: 2_000,
    minimumParagraphLength: 100,
  },
  ...extra,
});

function setup(
  generate: (r: GenerationRequest, s?: AbortSignal) => Promise<string>,
) {
  const signals: AbortSignal[] = [];
  const spy = vi.fn(async (r: GenerationRequest, s?: AbortSignal) => {
    signals.push(s!);
    return { text: await generate(r, s), modelId: "m" };
  });
  const reserve = vi.fn(async () => undefined);
  let time = 0;
  const service = new WritingService(
    () => ({ generate: spy }) as unknown as AiProvider,
    reserve,
    () => time,
  );
  return {
    service,
    spy,
    reserve,
    signals,
    advance: (ms: number) => (time += ms),
  };
}

describe("request economy", () => {
  it("shares identical requests and then answers from memory", async () => {
    const { service, spy, reserve } = setup(async () => "New text.");
    await Promise.all([
      service.run(job()),
      service.run(job({ requestId: "b", owner: "2" })),
    ]);
    await service.run(job({ requestId: "c" }));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(reserve).toHaveBeenCalledTimes(1);
  });
  it("does not cache unreadable results or private-window results", async () => {
    const { service, spy } = setup(async () => "not json");
    const grammar = job({ action: "grammar" });
    await expect(service.run(grammar)).rejects.toThrow("readable");
    await expect(service.run(grammar)).rejects.toThrow("readable");
    await service.run(job({ remember: false }));
    await service.run(job({ remember: false }));
    expect(spy).toHaveBeenCalledTimes(4);
  });
  it("cancelling one waiter leaves the other; cancelling all aborts", async () => {
    let finish!: (value: string) => void;
    const { service, signals } = setup(
      () => new Promise<string>((resolve) => (finish = resolve)),
    );
    const first = service.run(job());
    const second = service.run(job({ requestId: "b" }));
    await vi.waitFor(() => expect(signals).toHaveLength(1));
    service.cancel("2", "a");
    service.cancel("1", "a");
    await expect(first).rejects.toMatchObject({ code: "cancelled" });
    expect(signals[0]!.aborted).toBe(false);
    finish("Done.");
    await expect(second).resolves.toMatchObject({ text: "Done." });

    const third = service.run(job({ text: "Other." }));
    await vi.waitFor(() => expect(signals).toHaveLength(2));
    service.cancelAll();
    await expect(third).rejects.toMatchObject({ code: "cancelled" });
    expect(signals[1]!.aborted).toBe(true);
  });
  it("pauses only automatic checks after a rate limit", async () => {
    const { service, spy, advance } = setup(async () => {
      throw new ProviderError("rate_limited", "Limit.");
    });
    await expect(service.run(job())).rejects.toThrow("Limit.");
    await expect(service.run(job({ automatic: true }))).rejects.toThrow(
      "paused",
    );
    expect(spy).toHaveBeenCalledTimes(1);
    advance(61_000);
    await expect(service.run(job({ automatic: true }))).rejects.toThrow(
      "Limit.",
    );
  });
  it("sends nothing once the daily budget is spent", async () => {
    const { service, spy, reserve } = setup(async () => "x");
    reserve.mockRejectedValue(
      new ProviderError("budget_exceeded", "Daily limit."),
    );
    await expect(service.run(job())).rejects.toThrow("Daily limit.");
    expect(spy).not.toHaveBeenCalled();
  });
});
