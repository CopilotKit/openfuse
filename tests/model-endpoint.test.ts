import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { type BaseEvent, EventType } from "@ag-ui/core";
import { lastValueFrom, of, throwError, toArray } from "rxjs";
import {
  explainModelFailures,
  isModelConnectionFailure,
  modelEndpoint,
  modelUnreachableMessage,
  probeModelEndpoint,
} from "../apps/server/src/engine/model-endpoint.ts";

function withEnv(values: Record<string, string | undefined>, run: () => void) {
  const saved = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  for (const [key, value] of Object.entries(values))
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  try {
    run();
  } finally {
    for (const [key, value] of Object.entries(saved))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  }
}

async function withEnvAsync<T>(
  values: Record<string, string | undefined>,
  run: () => Promise<T>,
): Promise<T> {
  const saved = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  for (const [key, value] of Object.entries(values))
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  try {
    return await run();
  } finally {
    for (const [key, value] of Object.entries(saved))
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  }
}

const runError = (message: string) => ({ type: EventType.RUN_ERROR, message }) as BaseEvent;

test("a refused local connection is named with the command that starts it", () => {
  withEnv({ MODEL: "openai/qwen2.5:1.5b", OPENAI_BASE_URL: "http://127.0.0.1:11434/v1" }, () => {
    assert.equal(modelEndpoint(), "http://127.0.0.1:11434/v1");
    const message = modelUnreachableMessage();
    assert.match(message, /127\.0\.0\.1:11434/);
    assert.match(message, /pnpm model:local/);
  });
});

test("a hosted endpoint is reported without the local-model advice", () => {
  withEnv(
    { MODEL: "openai/google/gemma-4-31b-it:free", OPENAI_BASE_URL: "https://openrouter.ai/api/v1" },
    () => {
      const message = modelUnreachableMessage();
      assert.match(message, /openrouter\.ai/);
      assert.doesNotMatch(message, /pnpm model:local/);
      assert.match(message, /MODEL=openai\/google\/gemma-4-31b-it:free/);
    },
  );
});

test("only transport failures are treated as an unreachable model", () => {
  for (const message of [
    "fetch failed",
    "Connection error.",
    "connect ECONNREFUSED 127.0.0.1:11434",
    "getaddrinfo ENOTFOUND example.invalid",
    "The operation was aborted due to timeout",
  ])
    assert.equal(isModelConnectionFailure(message), true, message);
  for (const message of [
    "401 Incorrect API key provided",
    "429 rate limit exceeded",
    "Invalid model string",
  ])
    assert.equal(isModelConnectionFailure(message), false, message);
});

test("a rate-limited endpoint is limited, not a rejected key", async () => {
  const server = createServer((_request, response) => {
    response.writeHead(429, { "content-type": "application/json" });
    response.end(JSON.stringify({ error: { message: "temporarily rate-limited upstream" } }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  try {
    const result = await withEnvAsync(
      {
        MODEL: "openai/free-model",
        OPENAI_BASE_URL: `http://127.0.0.1:${address.port}/v1`,
        OPENAI_API_KEY: "test-key",
      },
      () => probeModelEndpoint(),
    );
    assert.equal(result.state, "limited");
    assert.match(result.message ?? "", /rate-limited/);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("a run error event carries the explanation instead of the transport text", async () => {
  const events = await lastValueFrom(
    explainModelFailures(
      of(runError("Connection error."), { type: EventType.RUN_FINISHED } as BaseEvent),
      "openai/other-model",
    ).pipe(toArray()),
  );
  assert.equal(events.length, 2);
  assert.match((events[0] as { message: string }).message, /not answering|can't reach/);
});

test("an unrelated provider error keeps its own message", async () => {
  const events = await lastValueFrom(
    explainModelFailures(of(runError("401 Incorrect API key provided")), "openai/gpt-5").pipe(
      toArray(),
    ),
  );
  assert.equal((events[0] as { message: string }).message, "401 Incorrect API key provided");
});

test("a thrown connection failure is re-raised with the explanation", async () => {
  await assert.rejects(
    lastValueFrom(
      explainModelFailures(
        throwError(() => new Error("fetch failed")),
        "openai/gpt-5",
      ),
    ),
    /not answering|can't reach/,
  );
  await assert.rejects(
    lastValueFrom(
      explainModelFailures(
        throwError(() => new Error("401 Incorrect API key provided")),
        "openai/gpt-5",
      ),
    ),
    /Incorrect API key/,
  );
});
