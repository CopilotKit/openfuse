import { type BaseEvent, EventType } from "@ag-ui/core";
import { catchError, map, type Observable, throwError } from "rxjs";

/** Same "provider/model" split as the adapter in tanstack-agent.ts. */
export function modelProvider(spec: string) {
  return (spec.trim().match(/^([^/:]*)[/:](.*)$/) ?? [])[1]?.toLowerCase() ?? "";
}

/** The endpoint a provider talks to, including whatever base URL override is configured. */
export function modelEndpoint(spec = process.env.MODEL ?? "") {
  switch (modelProvider(spec)) {
    case "openai":
      return process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1";
    case "anthropic":
      // The Anthropic SDK adds /v1 itself, so the override is stored without it.
      return (
        process.env.ANTHROPIC_BASE_URL?.trim().replace(/\/v1\/?$/, "") ||
        "https://api.anthropic.com"
      );
    case "google":
    case "gemini":
    case "google-gemini":
      return `${
        process.env.GOOGLE_GENERATIVE_AI_BASE_URL?.trim().replace(/\/v1beta\/?$/, "") ||
        "https://generativelanguage.googleapis.com"
      }/v1beta`;
    default:
      return "";
  }
}

/** A model served by the same machine: no key, but nothing else can reach it either. */
export function isLocalEndpoint(url: string) {
  return /^https?:\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\])(:|\/|$)/i.test(url);
}

// Transport failures only. A rejected key or a rate limit has its own provider message,
// which is already specific enough to show.
const connectionFailure =
  /ECONNREFUSED|ECONNRESET|ENOTFOUND|EHOSTUNREACH|ETIMEDOUT|EAI_AGAIN|EPIPE|UND_ERR|fetch failed|Connection error|socket hang up|network error|timed out|timeout|aborted|terminated|Unable to connect/i;

export function isModelConnectionFailure(message: string) {
  return connectionFailure.test(message);
}

/** A throttled shared free pool, not a rejected key: another model may still answer. */
const rateLimitFailure = /\b429\b|rate.?limit|too many requests|quota exceeded/i;

export function isModelRateLimit(error: unknown) {
  const status = (error as { status?: unknown; statusCode?: unknown } | null) ?? {};
  const code = typeof status.status === "number" ? status.status : status.statusCode;
  if (code === 429) return true;
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return rateLimitFailure.test(message);
}

export function modelUnreachableMessage(spec = process.env.MODEL ?? "") {
  const endpoint = modelEndpoint(spec);
  const at = endpoint || "the configured model endpoint";
  if (isLocalEndpoint(endpoint))
    return (
      `I can't reach the model at ${at}, which runs on this machine. ` +
      "Start it with `pnpm model:local`, or point `OPENAI_BASE_URL` at a hosted endpoint " +
      '(README: "Run on a free hosted model").'
    );
  return (
    `The model at ${at} is not answering right now (MODEL=${spec || "unset"}). ` +
    "Check the key and base URL for that provider, or switch models, then retry."
  );
}

/**
 * Turns a connection failure into a sentence that names the endpoint and the fix.
 * The run would otherwise reach the app as "fetch failed" or "Connection error".
 */
export function explainModelFailures(events: Observable<BaseEvent>, spec: string) {
  const explain = () => modelUnreachableMessage(spec);
  return events.pipe(
    catchError((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return throwError(() => (isModelConnectionFailure(message) ? new Error(explain()) : error));
    }),
    map((event) => {
      if (event.type !== EventType.RUN_ERROR) return event;
      const message = typeof event.message === "string" ? event.message : "";
      return message && isModelConnectionFailure(message)
        ? { ...event, message: explain() }
        : event;
    }),
  );
}

export type ModelProbeState =
  | "ready"
  | "unreachable"
  | "rejected"
  | "limited"
  | "missing"
  | "scripted"
  | "optional";

export interface ModelProbeResult {
  state: ModelProbeState;
  endpoint: string;
  detail?: string;
  message?: string;
}

/**
 * One tiny request, so a down endpoint is discovered before the first message.
 * Cached by the caller; this function always performs the request.
 */
export async function probeModelEndpoint(
  spec = process.env.MODEL ?? "",
): Promise<ModelProbeResult> {
  const provider = modelProvider(spec);
  const endpoint = modelEndpoint(spec);
  if (!spec) return { state: "missing", endpoint, message: "MODEL is not set" };
  if (!endpoint) return { state: "missing", endpoint, message: `Unknown provider for ${spec}` };

  const keyName =
    provider === "anthropic"
      ? "ANTHROPIC_API_KEY"
      : provider === "openai"
        ? "OPENAI_API_KEY"
        : "GOOGLE_API_KEY";
  const key = (process.env[keyName] ?? "").trim();
  if (!key) return { state: "missing", endpoint, message: `${keyName} is not set` };

  const id = spec.slice(spec.indexOf("/") + 1);
  let url = "";
  const headers: Record<string, string> = { "content-type": "application/json" };
  let body: unknown;
  if (provider === "openai") {
    url = `${endpoint}/chat/completions`;
    headers.authorization = `Bearer ${key}`;
    body = { model: id, messages: [{ role: "user", content: "hi" }], max_tokens: 1 };
  } else if (provider === "anthropic") {
    url = `${endpoint}/v1/messages`;
    headers["x-api-key"] = key;
    headers["anthropic-version"] = "2023-06-01";
    body = { model: id, max_tokens: 1, messages: [{ role: "user", content: "hi" }] };
  } else {
    url = `${endpoint}/models/${encodeURIComponent(id)}:generateContent?key=${encodeURIComponent(key)}`;
    body = {
      contents: [{ role: "user", parts: [{ text: "hi" }] }],
      generationConfig: { maxOutputTokens: 1 },
    };
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(4000),
    });
  } catch (error) {
    const code = (error as { cause?: { code?: string } })?.cause?.code;
    return {
      state: "unreachable",
      endpoint,
      detail: code ? `${endpoint} (${code})` : endpoint,
      message: modelUnreachableMessage(spec),
    };
  }
  if (response.status === 401 || response.status === 403)
    return { state: "rejected", endpoint, message: `${keyName} was rejected (${response.status})` };
  // A shared free pool throttles rather than rejects; the key is still valid.
  if (response.status === 429) {
    const text = await response.text().catch(() => "");
    return {
      state: "limited",
      endpoint,
      message: text.slice(0, 160).replace(/\s+/g, " ") || `Rate limited (${response.status})`,
    };
  }
  if (response.status >= 500)
    return {
      state: "unreachable",
      endpoint,
      message: `${endpoint} answered HTTP ${response.status}`,
    };
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    return {
      state: "rejected",
      endpoint,
      message: text.slice(0, 160).replace(/\s+/g, " ") || `HTTP ${response.status}`,
    };
  }
  return { state: "ready", endpoint, message: "answering" };
}
