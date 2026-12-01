import assert from "node:assert/strict";
import test from "node:test";
import { EventType, type RunAgentInput } from "@ag-ui/core";
import type { BuiltInAgent } from "@copilotkit/runtime/v2";
import { MODEL_MAX_RETRIES, parseModelFallbacks } from "../apps/server/src/config.ts";
import { isModelRateLimit } from "../apps/server/src/engine/model-endpoint.ts";
import { tanstackAgent } from "../apps/server/src/engine/tanstack-agent.ts";
import { modelFixture } from "./helpers/model.ts";

const run = (agent: BuiltInAgent) => {
  const input: RunAgentInput = {
    threadId: "fallback-fixture",
    runId: "fallback-fixture-run",
    messages: [{ id: "m1", role: "user", content: "Reply briefly." }],
    state: {},
    tools: [],
    context: [],
    forwardedProps: {},
  };
  return new Promise<{ error?: string; finished: boolean; text: string }>((resolve) => {
    let error: string | undefined;
    let finished = false;
    let text = "";
    agent.run(input).subscribe({
      next: (event) => {
        if (
          (event.type === EventType.TEXT_MESSAGE_CHUNK ||
            event.type === EventType.TEXT_MESSAGE_CONTENT) &&
          "delta" in event &&
          typeof event.delta === "string"
        )
          text += event.delta;
        if (event.type === EventType.RUN_ERROR && "message" in event) error = String(event.message);
        if (event.type === EventType.RUN_FINISHED) finished = true;
      },
      error: (cause) => {
        if (error === undefined) error = String(cause);
        resolve({ error, finished: false, text });
      },
      complete: () => resolve({ error, finished, text }),
    });
  });
};

const agent = (fallbacks?: string[]) =>
  tanstackAgent({
    model: "openai/primary-free",
    fallbacks,
    maxSteps: 2,
    tools: [],
    prompt: "Reply briefly.",
  });

const models = (requests: { body: string }[]) =>
  requests.map((request) => (JSON.parse(request.body) as { model?: string }).model);

// The provider SDK retries a 429 with backoff before the run ever sees the failure.
const attempts = MODEL_MAX_RETRIES + 1;

test("a rate-limited primary falls back to the next model and finishes the run", async (t) => {
  const { requests } = await modelFixture(t, () => undefined, {
    errorStatus: (index) => (index < attempts ? 429 : undefined),
  });
  const outcome = await run(agent(["openai/next-free"]));
  assert.equal(outcome.error, undefined);
  assert.equal(outcome.finished, true);
  assert.deepEqual(models(requests), [...Array(attempts).fill("primary-free"), "next-free"]);
});

test("the fallbacks are tried in the configured order", async (t) => {
  const { requests } = await modelFixture(t, () => undefined, {
    errorStatus: (index) => (index < attempts * 2 ? 429 : undefined),
  });
  const outcome = await run(agent(["openai/next-free", "openai/third-free"]));
  assert.equal(outcome.error, undefined);
  assert.equal(outcome.finished, true);
  assert.deepEqual(models(requests), [
    ...Array(attempts).fill("primary-free"),
    ...Array(attempts).fill("next-free"),
    "third-free",
  ]);
});

test("a rate limit with every model configured still reports the failure", async (t) => {
  const { requests } = await modelFixture(t, () => undefined, { errorStatus: () => 429 });
  const outcome = await run(agent(["openai/next-free"]));
  assert.equal(outcome.finished, false);
  assert.match(outcome.error ?? "", /429|Fixture provider failure/);
  assert.ok(models(requests).includes("next-free"), "the fallback was attempted");
});

test("a rate limit after the model has replied is not replayed on a fallback", async (t) => {
  const { requests } = await modelFixture(t, () => undefined, {
    dropAfterText: () => true,
  });
  const outcome = await run(agent(["openai/next-free"]));
  assert.equal(outcome.finished, false);
  assert.ok(outcome.error);
  assert.deepEqual(models(requests), ["primary-free"]);
  assert.equal(outcome.text, "Hello partial ", "delivered text is never repeated");
});

test("a rejected key is not retried on another model", async (t) => {
  const { requests } = await modelFixture(t, () => undefined, { errorStatus: () => 401 });
  const outcome = await run(agent(["openai/next-free"]));
  assert.equal(outcome.finished, false);
  assert.equal(requests.length, 1);
});

test("without fallbacks a rate-limited primary fails as before", async (t) => {
  const { requests } = await modelFixture(t, () => undefined, { errorStatus: () => 429 });
  const outcome = await run(agent());
  assert.equal(outcome.finished, false);
  assert.deepEqual(models(requests), Array(attempts).fill("primary-free"));
});

test("MODEL_FALLBACKS is parsed in order without blanks, repeats or the primary", () => {
  const saved = process.env.MODEL_FALLBACKS;
  const savedModel = process.env.MODEL;
  try {
    process.env.MODEL = "openai/primary";
    process.env.MODEL_FALLBACKS = " openai/second , ,openai/primary,openai/third,openai/second,";
    assert.deepEqual(parseModelFallbacks(), ["openai/second", "openai/third"]);
    process.env.MODEL_FALLBACKS = "";
    assert.deepEqual(parseModelFallbacks(), []);
    delete process.env.MODEL_FALLBACKS;
    assert.deepEqual(parseModelFallbacks(), []);
  } finally {
    if (saved === undefined) delete process.env.MODEL_FALLBACKS;
    else process.env.MODEL_FALLBACKS = saved;
    if (savedModel === undefined) delete process.env.MODEL;
    else process.env.MODEL = savedModel;
  }
});

test("only throttling errors count as a rate limit", () => {
  assert.equal(isModelRateLimit(new Error("429 Provider returned error")), true);
  assert.equal(isModelRateLimit(new Error("Rate limit exceeded")), true);
  assert.equal(isModelRateLimit(Object.assign(new Error("failed"), { status: 429 })), true);
  assert.equal(isModelRateLimit(new Error("401 Incorrect API key provided")), false);
  assert.equal(isModelRateLimit(new Error("fetch failed")), false);
  assert.equal(isModelRateLimit(undefined), false);
});
