import { afterEach, describe, expect, it, vi } from "vitest";
import { OpenRouterProvider } from "../../apps/extension/providers/openrouter";

const model = (id = "test/model:free", params = ["response_format"]) => ({
  data: [
    {
      id,
      name: "Test model",
      description: "fixture",
      context_length: 8192,
      pricing: { prompt: "0", completion: "0" },
      supported_parameters: params,
      architecture: { input_modalities: ["text"], output_modalities: ["text"] },
    },
  ],
});
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const completion = {
  model: "test/model:free",
  choices: [{ message: { content: '{"issues":[]}' } }],
  usage: { prompt_tokens: 5, completion_tokens: 2 },
};

describe("OpenRouter adapter", () => {
  it("discovers model capabilities and validates the current key", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(model()))
      .mockResolvedValueOnce(
        json({ data: { label: "masked key", limit_remaining: 4 } }),
      );
    const client = new OpenRouterProvider(
      async () => "sk-or-test-key",
      fetcher,
    );
    expect((await client.listModels())[0]?.capabilities.structuredOutput).toBe(
      true,
    );
    expect(await client.testConnection()).toEqual({
      label: "masked key",
      remainingCredits: 4,
    });
    expect(fetcher.mock.calls[0]?.[0]).toBe(
      "https://openrouter.ai/api/v1/models?output_modalities=text",
    );
  });
  it("sends bearer auth and structured output for capable free models", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(model()))
      .mockResolvedValueOnce(json(completion));
    const client = new OpenRouterProvider(
      async () => "sk-or-test-key",
      fetcher,
    );
    const result = await client.generate({
      modelId: "test/model:free",
      system: "system",
      prompt: "prompt",
      maxOutputTokens: 100,
      temperature: 0.2,
      jsonMode: true,
      freeOnly: true,
    });
    expect(result.text).toBe('{"issues":[]}');
    expect(fetcher.mock.calls[1]?.[1]?.headers).toMatchObject({
      Authorization: "Bearer sk-or-test-key",
    });
    expect(
      JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body)).response_format,
    ).toEqual({ type: "json_object" });
  });
  it("blocks paid models in free-only mode before completion", async () => {
    const paid = {
      data: [
        {
          ...model().data[0],
          id: "test/model",
          pricing: { prompt: "0.00001", completion: "0.00002" },
        },
      ],
    };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json(paid));
    const client = new OpenRouterProvider(
      async () => "sk-or-test-key",
      fetcher,
    );
    await expect(
      client.generate({
        modelId: "test/model",
        system: "s",
        prompt: "p",
        maxOutputTokens: 100,
        temperature: 0.2,
        jsonMode: false,
        freeOnly: true,
      }),
    ).rejects.toMatchObject({ code: "model_unavailable" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("falls back to prompt-only JSON when response_format is rejected", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(model()))
      .mockResolvedValueOnce(json({ error: { message: "unsupported" } }, 400))
      .mockResolvedValueOnce(json(completion));
    const client = new OpenRouterProvider(
      async () => "sk-or-test-key",
      fetcher,
    );
    await client.generate({
      modelId: "test/model:free",
      system: "s",
      prompt: "p",
      maxOutputTokens: 100,
      temperature: 0.2,
      jsonMode: true,
      freeOnly: true,
    });
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(
      JSON.parse(String(fetcher.mock.calls[2]?.[1]?.body)),
    ).not.toHaveProperty("response_format");
  });
  it("normalizes invalid key, cancellation, and bounded rate-limit errors", async () => {
    const unauthorized = new OpenRouterProvider(
      async () => "key",
      vi.fn<typeof fetch>().mockResolvedValue(json({}, 401)),
    );
    await expect(unauthorized.testConnection()).rejects.toMatchObject({
      code: "invalid_key",
    });
    const throttledFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(json({}, 429));
    const throttled = new OpenRouterProvider(async () => "key", throttledFetch);
    await expect(throttled.testConnection()).rejects.toMatchObject({
      code: "rate_limited",
    });
    expect(throttledFetch).toHaveBeenCalledTimes(3);
    const controller = new AbortController();
    controller.abort();
    const cancelled = new OpenRouterProvider(
      async () => "key",
      vi
        .fn<typeof fetch>()
        .mockRejectedValue(new DOMException("Aborted", "AbortError")),
    );
    await expect(
      cancelled.testConnection(controller.signal),
    ).rejects.toMatchObject({ code: "cancelled" });
  });
  it("normalizes a provider request timeout", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new DOMException("Timeout", "TimeoutError")),
            { once: true },
          );
        }),
    );
    const client = new OpenRouterProvider(async () => "key", fetcher, 10);
    await expect(client.testConnection()).rejects.toMatchObject({
      code: "timeout",
    });
  });
  it("rejects malformed provider responses", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(model()))
      .mockResolvedValueOnce(
        json({ choices: [{ message: { content: null } }] }),
      );
    const client = new OpenRouterProvider(async () => "key", fetcher);
    await expect(
      client.generate({
        modelId: "test/model:free",
        system: "s",
        prompt: "p",
        maxOutputTokens: 100,
        temperature: 0.2,
        jsonMode: false,
        freeOnly: true,
      }),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });

  const request = {
    modelId: "test/model:free",
    system: "s",
    prompt: "p",
    maxOutputTokens: 100,
    temperature: 0.2,
    jsonMode: false,
    freeOnly: true,
  };
  const client = (...responses: Response[]) => {
    const fetcher = vi.fn<typeof fetch>();
    for (const response of responses) fetcher.mockResolvedValueOnce(response);
    return {
      fetcher,
      provider: new OpenRouterProvider(async () => "key", fetcher),
    };
  };
  const finished = (finish_reason: string, content = "partial") =>
    json({ choices: [{ finish_reason, message: { content } }] });

  afterEach(() => vi.unstubAllGlobals());

  it("calls the platform fetch without a foreign receiver", async () => {
    // Browsers throw "Illegal invocation" when fetch is called as a method.
    vi.stubGlobal("fetch", function (this: unknown) {
      if (this !== undefined && this !== globalThis)
        throw new TypeError("Illegal invocation");
      return Promise.resolve(json({ data: {} }));
    });
    const provider = new OpenRouterProvider(async () => "key");
    await expect(provider.testConnection()).resolves.toEqual({});
  });
  it("accepts a key with no spending limit", async () => {
    const { provider } = client(
      json({ data: { label: "k", limit_remaining: null } }),
    );
    await expect(provider.testConnection()).resolves.toEqual({ label: "k" });
  });
  it("treats the free router as free and priced models as paid", async () => {
    const { provider } = client(
      json({
        data: [
          {
            id: "openrouter/free",
            pricing: { prompt: "0", completion: "0" },
          },
          {
            id: "openrouter/auto",
            pricing: { prompt: "-1", completion: "-1" },
          },
          { id: "zero/no-suffix", pricing: { prompt: "0", completion: "0" } },
          { id: "broken" },
        ],
      }),
    );
    expect((await provider.listModels()).map((m) => [m.id, m.free])).toEqual([
      ["openrouter/free", true],
      ["openrouter/auto", false],
      ["zero/no-suffix", false],
    ]);
  });
  it.each([
    ["length", "truncated"],
    ["content_filter", "request_blocked"],
    ["error", "invalid_response"],
  ])("never returns output that finished with %s", async (reason, code) => {
    const { provider } = client(json(model()), finished(reason));
    await expect(provider.generate(request)).rejects.toMatchObject({ code });
  });
  it("reads errors delivered with status 200", async () => {
    const { provider } = client(
      json(model()),
      json({ error: { code: 402, message: "secret upstream detail" } }),
    );
    await expect(provider.generate(request)).rejects.toMatchObject({
      code: "insufficient_credits",
      message: expect.not.stringContaining("secret"),
    });
  });
  it.each([
    [403, "request_blocked"],
    [404, "model_unavailable"],
    [500, "unknown"],
  ])("normalizes HTTP %i", async (status, code) => {
    const { provider } = client(json({}, status));
    await expect(provider.testConnection()).rejects.toMatchObject({ code });
  });
  it("does not retry when the server asks for a long wait", async () => {
    const { provider, fetcher } = client(
      new Response("{}", { status: 429, headers: { "Retry-After": "3600" } }),
    );
    await expect(provider.testConnection()).rejects.toMatchObject({
      code: "rate_limited",
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("does not resend a completion whose outcome is unknown", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(model()))
      .mockRejectedValue(new TypeError("connection reset"));
    const provider = new OpenRouterProvider(async () => "key", fetcher);
    await expect(provider.generate(request)).rejects.toMatchObject({
      code: "network",
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("OpenRouter speed options", () => {
  const request = {
    modelId: "test/model:free",
    system: "system",
    prompt: "prompt",
    freeOnly: true,
  };
  const thinking = (reasoning: unknown) => {
    const list = model();
    return { data: [{ ...list.data[0], reasoning }] };
  };
  const events = (lines: string[]) =>
    new Response(lines.join("\n\n") + "\n\n", {
      headers: { "Content-Type": "text/event-stream" },
    });
  const delta = (content: string, finish?: string) =>
    `data: ${JSON.stringify({ model: "m", choices: [{ delta: { content }, finish_reason: finish }] })}`;
  const sent = (fetcher: ReturnType<typeof vi.fn<typeof fetch>>, call = 1) =>
    JSON.parse(String(fetcher.mock.calls[call]?.[1]?.body)) as Record<
      string,
      unknown
    >;
  const client = (...responses: Response[]) => {
    const fetcher = vi.fn<typeof fetch>();
    for (const response of responses) fetcher.mockResolvedValueOnce(response);
    return {
      fetcher,
      provider: new OpenRouterProvider(async () => "sk-or-test-key", fetcher),
    };
  };

  it("asks for the least thinking allowed and a low-latency host", async () => {
    for (const [reasoning, effort] of [
      [{ supported_efforts: null }, "none"],
      [{ supported_efforts: null, mandatory: true }, "minimal"],
      [{ supported_efforts: ["high", "low"] }, "low"],
      [{ supported_efforts: ["high"] }, undefined],
      [{}, undefined],
    ] as const) {
      const { fetcher, provider } = client(
        json(thinking(reasoning)),
        json(completion),
      );
      await provider.generate(request);
      expect(sent(fetcher).reasoning).toEqual(effort && { effort });
      expect(sent(fetcher).provider).toEqual({ sort: "latency" });
      expect(sent(fetcher).stream).toBe(false);
    }
  });

  it("drops the tuning fields when a model rejects them", async () => {
    const { fetcher, provider } = client(
      json(thinking({ supported_efforts: null })),
      json({}, 400),
      json(completion),
    );
    await provider.generate(request);
    expect(sent(fetcher, 2)).not.toHaveProperty("reasoning");
    expect(sent(fetcher, 2)).not.toHaveProperty("provider");
  });

  it("streams an answer, skipping keep-alive comments", async () => {
    const { fetcher, provider } = client(
      json(model()),
      events([
        ": OPENROUTER PROCESSING",
        delta("Hello "),
        delta("there", "stop"),
        "data: [DONE]",
      ]),
    );
    const seen: string[] = [];
    const result = await provider.generate(request, undefined, (text) =>
      seen.push(text),
    );
    expect(sent(fetcher).stream).toBe(true);
    expect(seen).toEqual(["Hello ", "Hello there"]);
    expect(result).toMatchObject({ text: "Hello there", modelId: "m" });
  });

  it("never returns a partial or failed stream", async () => {
    for (const [lines, code] of [
      [[delta("Hel")], "network"],
      [[delta("Hel"), 'data: {"error":{"code":429}}'], "rate_limited"],
      [[delta("Hel", "length")], "truncated"],
      [["data: not json"], "invalid_response"],
    ] as const) {
      const { provider } = client(json(model()), events([...lines]));
      await expect(
        provider.generate(request, undefined, () => undefined),
      ).rejects.toMatchObject({ code });
    }
  });

  it("reuses a saved model list after a restart", async () => {
    let saved: unknown;
    const store = {
      load: async () => saved,
      save: async (value: unknown) => {
        saved = value;
      },
    };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json(model()));
    const start = () =>
      new OpenRouterProvider(async () => "key", fetcher, 45_000, store);
    await start().listModels();
    expect(await start().listModels()).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
    fetcher.mockResolvedValueOnce(json(model()));
    await start().listModels(undefined, 0);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
