#!/usr/bin/env node
// Points the chat at a free hosted model, so a deployed server has one too. Unlike
// model:local this endpoint is reachable from anywhere, including Render and phones.
//
//   pnpm model:hosted --provider openrouter --key sk-or-...        # free models, free key
//   pnpm model:hosted --provider google --key AIza...              # Gemini free tier
//   pnpm model:hosted --provider openrouter --key ... --write-env  # also update .env
//   pnpm model:hosted --provider openrouter --key ... --model google/gemma-4-31b-it:free
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (name) => {
  const index = args.indexOf(name);
  return index === -1 ? null : (args[index + 1] ?? null);
};

const providers = {
  openrouter: {
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    keys: ["OPENROUTER_API_KEY"],
    signup: "https://openrouter.ai/settings/keys",
    defaultModel: "google/gemma-4-31b-it:free",
    free: true,
  },
  google: {
    label: "Google AI Studio",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    keys: ["GOOGLE_API_KEY", "GEMINI_API_KEY"],
    signup: "https://aistudio.google.com/apikey",
    defaultModel: null,
    free: true,
  },
};

if (args.includes("--help") || args.includes("-h")) {
  console.log(`Usage: pnpm model:hosted --provider <openrouter|google> --key <key> [--write-env]

Checks the key against the provider, picks a free model, sends one test message, and
prints the environment variables to set. --write-env also writes them to .env.

Providers: ${Object.keys(providers).join(", ")}
Free keys:  https://openrouter.ai/settings/keys (OpenRouter, free ":free" models)
            https://aistudio.google.com/apikey (Gemini free tier)`);
  process.exit(0);
}

function read(file) {
  try {
    return readFileSync(join(root, file), "utf8");
  } catch {
    return null;
  }
}

function parseEnv(text) {
  const values = new Map();
  for (const line of (text ?? "").split("\n")) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const value = match[2].trim().replace(/^["']|["']$/g, "");
    if (value) values.set(match[1], value);
  }
  return values;
}

const env = parseEnv(read(".env"));
const writeEnv = args.includes("--write-env");

// A key prefix is enough to pick the provider, so `--provider` is optional when the
// key comes from the environment.
const providedKey = flag("--key") ?? process.env.OPENROUTER_API_KEY ?? process.env.GOOGLE_API_KEY;
let providerName = flag("--provider") ?? (providedKey?.startsWith("sk-or-") ? "openrouter" : null);
if (!providerName && providedKey?.startsWith("AIza")) providerName = "google";
if (!providerName) {
  console.error(`Which provider? Pass --provider ${Object.keys(providers).join(" or --provider ")}.
  OpenRouter  free key: https://openrouter.ai/settings/keys
  Google      free key: https://aistudio.google.com/apikey`);
  process.exit(1);
}
const provider = providers[providerName.toLowerCase()];
if (!provider) {
  console.error(
    `Unknown provider "${providerName}". Use one of: ${Object.keys(providers).join(", ")}.`,
  );
  process.exit(1);
}
const isGoogle = providerName.toLowerCase() === "google";

const key = providedKey ?? provider.keys.map((keyName) => env.get(keyName)).find(Boolean);
if (!key) {
  console.error(`No ${provider.label} key. Create a free one at ${provider.signup}
then rerun with --key <key> (it is written to .env, never committed).`);
  process.exit(1);
}

async function call(url, init = {}) {
  try {
    const response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(init.timeout ?? 30_000),
    });
    const body = await response.json().catch(() => null);
    return { response, body };
  } catch {
    return { response: null, body: null };
  }
}

// OpenRouter lists free models at any time; pick the default only if it is still free.
async function openRouterModel() {
  const requested = flag("--model")?.replace(/^openai\//, "");
  const { response, body } = await call(`${provider.baseUrl}/models`, {
    headers: { authorization: `Bearer ${key}` },
  });
  if (!response?.ok) {
    console.error(
      response
        ? `${provider.label} rejected the key (HTTP ${response.status}). Check it at ${provider.signup}`
        : `${provider.baseUrl} is unreachable from here. Check your connection.`,
    );
    process.exit(1);
  }
  const models = (body?.data ?? []).map((entry) => entry.id).filter(Boolean);
  const free = models.filter((id) => id.endsWith(":free"));
  if (requested) {
    if (!models.includes(requested)) {
      console.error(`"${requested}" is not offered by ${provider.label}.`);
      process.exit(1);
    }
    return { model: requested, free: free.includes(requested) };
  }
  if (free.includes(provider.defaultModel)) {
    // The first free model can be rate-limited upstream; keep the rest as fallbacks.
    return {
      model: provider.defaultModel,
      free: true,
      candidates: [provider.defaultModel, ...free.filter((id) => id !== provider.defaultModel)],
    };
  }
  if (free.length) {
    console.log(`${provider.defaultModel} is no longer free; using ${free[0]}.`);
    return { model: free[0], free: true, candidates: free };
  }
  console.error(
    `${provider.label} lists no free models right now. Pass --model to pick a paid one.`,
  );
  process.exit(1);
}

async function googleModel() {
  const requested = flag("--model")?.replace(/^google\//, "");
  const { response, body } = await call(
    `${provider.baseUrl}/models?key=${encodeURIComponent(key)}&pageSize=200`,
  );
  if (!response?.ok) {
    console.error(
      response
        ? `${provider.label} rejected the key (HTTP ${response.status}). Check it at ${provider.signup}`
        : `${provider.baseUrl} is unreachable from here. Check your connection.`,
    );
    process.exit(1);
  }
  const usable = (body?.models ?? [])
    .filter((model) => model.supportedGenerationMethods?.includes("generateContent"))
    .map((model) => String(model.name).replace(/^models\//, ""));
  if (requested) {
    if (!usable.includes(requested)) {
      console.error(
        `"${requested}" cannot generate text with this key. Try: ${usable.slice(0, 8).join(", ")}`,
      );
      process.exit(1);
    }
    return { model: requested };
  }
  // Prefer a general flash model: cheap, fast, and on the free tier.
  const flash = usable.filter(
    (id) => /flash/i.test(id) && !/thinking|image|tts|live|exp|embedding/i.test(id),
  );
  const model = flash.find((id) => !/preview|lite|8b/i.test(id)) ?? flash[0] ?? usable[0];
  if (!model) {
    console.error("This key lists no text models.");
    process.exit(1);
  }
  return { model };
}

const chosen = isGoogle ? await googleModel() : await openRouterModel();
const candidates = chosen.candidates ?? [chosen.model];
const spec = (modelId) => (isGoogle ? `google/${modelId}` : `openai/${modelId}`);

const replyText = ({ body }) =>
  typeof body?.choices?.[0]?.message?.content === "string"
    ? body.choices[0].message.content.trim()
    : (body?.candidates?.[0]?.content?.parts ?? [])
        .map((part) => part.text ?? "")
        .join("")
        .trim();

let modelId = candidates[0];
let completion = null;
let text = "";
for (const candidate of candidates) {
  modelId = candidate;
  process.stdout.write(
    `${candidate === candidates[0] ? "" : "\n"}Asking ${provider.label} / ${candidate} for a reply… `,
  );
  completion = isGoogle
    ? await call(
        `${provider.baseUrl}/models/${encodeURIComponent(candidate)}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            contents: [
              { role: "user", parts: [{ text: "Reply in one short sentence: it works." }] },
            ],
            generationConfig: { maxOutputTokens: 40 },
          }),
          timeout: 60_000,
        },
      )
    : await call(`${provider.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: candidate,
          messages: [{ role: "user", content: "Reply in one short sentence: it works." }],
          max_tokens: 40,
        }),
        timeout: 60_000,
      });
  text = replyText(completion);
  if (text) break;
}

const { response, body } = completion;

if (!text) {
  const detail =
    body?.error?.message ??
    body?.error?.status ??
    (response ? `HTTP ${response.status}` : "no response");
  console.error(`failed.\n${detail}`);
  if (response?.status === 401 || response?.status === 403)
    console.error(
      `That key was rejected. Create or copy a ${provider.label} key at ${provider.signup}.`,
    );
  if (/rate|quota/i.test(String(detail)))
    console.error(
      "The free tier is busy or exhausted for today. Retry later or use another provider.",
    );
  process.exit(1);
}
console.log(`ok: “${text}”`);

// A free pool throttles one model while others answer, so keep the rest of the list
// the server can retry from when MODEL is rate-limited before it replies.
const fallbacks = candidates
  .filter((candidate) => candidate !== modelId)
  .slice(0, 3)
  .map(spec);

const settings = isGoogle
  ? [
      ["AGENT_BACKEND", "model"],
      ["MODEL", spec(modelId)],
      ["GOOGLE_API_KEY", key],
      ...(fallbacks.length ? [["MODEL_FALLBACKS", fallbacks.join(",")]] : []),
    ]
  : [
      ["AGENT_BACKEND", "model"],
      ["MODEL", spec(modelId)],
      ["OPENAI_API_KEY", key],
      ["OPENAI_BASE_URL", provider.baseUrl],
      ["OPENAI_CHAT_COMPLETIONS", "true"],
      ...(fallbacks.length ? [["MODEL_FALLBACKS", fallbacks.join(",")]] : []),
    ];

const printable = settings.map(
  ([keyName, value]) =>
    `  ${keyName}=${keyName.endsWith("_API_KEY") ? `<${provider.label} key>` : value}`,
);
console.log(
  `\nSet these to use it${writeEnv ? " (written to .env)" : " (or rerun with --write-env)"}:`,
);
console.log(printable.join("\n"));

if (!writeEnv) process.exit(0);

const existing = read(".env");
if (existing === null) {
  console.error("\nNo .env found. Copy .env.example to .env first.");
  process.exit(1);
}
let updated = existing;
for (const [keyName, value] of settings) {
  const line = `${keyName}=${value}`;
  const pattern = new RegExp(`^\\s*#?\\s*${keyName}\\s*=.*$`, "m");
  updated = pattern.test(updated)
    ? updated.replace(pattern, line)
    : `${updated.replace(/\n?$/, "\n")}${line}\n`;
}
if (updated !== existing) writeFileSync(join(root, ".env"), updated);
console.log("\nUpdated .env. Restart the API to use it.");
console.log(
  `\nFor a deployed server, set the same variables on the host (Render: dashboard or render.yaml),\n` +
    `and keep the key out of git. Free ${provider.label} keys are rate limited per day.`,
);
