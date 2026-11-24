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
