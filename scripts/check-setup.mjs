#!/usr/bin/env node
// Prints which credentials are already configured and which are still missing.
// Values are never printed, only whether a key or secret exists.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const localOnly = process.argv.includes("--local-only");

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

function readJson(file) {
  const text = read(file);
  if (text === null) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function run(command, args) {
  try {
    return execFileSync(command, args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
}

const envFile = parseEnv(read(".env"));
const appJson = readJson("apps/mobile/app.json");

function setting(name) {
  return process.env[name]?.trim() || envFile.get(name) || "";
}

/** Same "provider/model" split as apps/server/src/engine/tanstack-agent.ts. */
function providerOf(spec) {
  return (/^([^/:]*)[/:](.*)$/.exec(spec.trim()) ?? [])[1]?.toLowerCase() ?? "";
}

/** The endpoint the server would call for this model, including base URL overrides. */
function endpointOf(spec) {
  switch (providerOf(spec)) {
    case "openai":
      return setting("OPENAI_BASE_URL") || "https://api.openai.com/v1";
    case "anthropic":
      return setting("ANTHROPIC_BASE_URL").replace(/\/v1\/?$/, "") || "https://api.anthropic.com";
    case "google":
    case "gemini":
    case "google-gemini":
      return `${
        setting("GOOGLE_GENERATIVE_AI_BASE_URL").replace(/\/v1beta\/?$/, "") ||
        "https://generativelanguage.googleapis.com"
      }/v1beta`;
    default:
      return "";
  }
}

const keyNameOf = (provider) =>
  provider === "anthropic"
    ? "ANTHROPIC_API_KEY"
    : provider === "openai"
      ? "OPENAI_API_KEY"
      : "GOOGLE_API_KEY";

// One minimal message is the only way to know the endpoint answers for this key and model.
// Free models charge nothing for it; a paid key spends a handful of tokens.
async function probeModel() {
  const mode = setting("WORKSPACE_MODE") || "sample";
  const backend = (
    setting("AGENT_BACKEND") || (mode === "live" ? "model" : "sample")
  ).toLowerCase();
  if (backend === "agui")
    return {
      state: "optional",
      note: setting("AGENT_URL") ? "external agent" : "AGENT_URL not set",
      detail: setting("AGENT_URL"),
      fix: "set AGENT_URL to the hosted agent endpoint",
    };
  if (backend === "sample")
    return {
      state: "scripted",
      note: "scripted replies",
      fix: "set AGENT_BACKEND=model and a model to get real answers; `pnpm model:local` or `pnpm model:hosted`",
    };

  const spec = setting("MODEL");
  if (!spec)
    return {
      state: "missing",
      note: "not set",
      fix: "set MODEL=openai/<model-id>, then `pnpm model:hosted` for a free one",
    };
  const provider = providerOf(spec);
  const endpoint = endpointOf(spec);
  const key = setting(keyNameOf(provider));
  if (!endpoint)
    return {
      state: "missing",
      note: "unknown provider",
      detail: `MODEL=${spec}`,
      fix: 'use "openai/", "anthropic/" or "google/" in front of the model ID',
    };
  if (!key)
    return {
      state: "missing",
      note: `${keyNameOf(provider)} missing`,
      detail: `MODEL=${spec}`,
      fix: "`pnpm model:local` (free, this machine) or `pnpm model:hosted` (free, hosted)",
    };

  const id = spec.slice(spec.indexOf("/") + 1) || spec.slice(spec.indexOf(":") + 1);
  const headers = { "content-type": "application/json" };
  let url;
  let body;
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

  const local = /^https?:\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\])(:|\/|$)/i.test(endpoint);
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
  } catch (error) {
    return {
      state: "unreachable",
      note: "not answering",
      detail: `${endpoint}${error?.cause?.code ? ` (${error.cause.code})` : ""}`,
      fix: local
        ? "start it with `pnpm model:local`, or switch to `pnpm model:hosted`"
        : `check the connection to ${new URL(endpoint).host} and the base URL`,
    };
  }
  if (response.status === 401 || response.status === 403)
    return {
      state: "rejected",
      note: `key rejected (${response.status})`,
      detail: `MODEL=${spec}`,
      fix: `check ${keyNameOf(provider)} for this endpoint`,
    };
  // A shared free pool throttles rather than rejects; the key is still valid.
  if (response.status === 429) {
    const text = await response.text().catch(() => "");
    return {
      state: "limited",
      note: `rate limited (${response.status})`,
      detail: text.slice(0, 160).replace(/\s+/g, " ") || `MODEL=${spec}`,
      fix: "wait for the free pool, or `pnpm model:hosted` to pick another free model",
    };
  }
  if (response.status >= 500)
    return {
      state: "unreachable",
      note: `not answering (${response.status})`,
      detail: `MODEL=${spec} at ${endpoint}`,
      fix: "check the provider status page and the base URL",
    };
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    return {
      state: "rejected",
      note: `error ${response.status}`,
      detail: text.slice(0, 160).replace(/\s+/g, " "),
      fix: `check MODEL=${spec} and the provider dashboard`,
    };
  }
  return { state: "ready", note: "answering", detail: `${spec} at ${endpoint}` };
}

const model = await probeModel();
const easJson = readJson("apps/mobile/eas.json");
const projectId = appJson?.expo?.extra?.eas?.projectId;
const hasProductionProfile = Boolean(easJson?.build?.production);

const remote = run("git", ["remote", "get-url", "origin"]);
const slug = remote ? /github\.com[:/]+([^/]+)\/([^/.\s]+)/.exec(remote.trim()) : null;
const repo = slug ? `${slug[1]}/${slug[2]}` : null;

// Repository secrets can only be listed with admin rights on the repo. A token
// without them is reported as unreadable rather than as "missing".
let repoSecrets = null;
if (repo && run("gh", ["--version"])) {
  const listed = run("gh", ["secret", "list", "-R", repo, "--json", "name", "--jq", ".[].name"]);
  if (listed !== null)
    repoSecrets = new Set(
      listed
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
    );
}

const sections = [];

function secret(name, fix) {
  const local = envFile.has(name) || Boolean(process.env[name]);
  const remoteKnown = repoSecrets?.has(name) ?? false;
  return {
    name,
    state: remoteKnown ? "ready" : local ? "local" : repoSecrets ? "missing" : "unknown",
    fix,
  };
}

function local(name, fix, required = true) {
  const present = envFile.has(name) || Boolean(process.env[name]);
  return { name, state: present ? "ready" : required ? "missing" : "optional", fix };
}

sections.push({
  title: "Local sample workspace",
  intro: "Needed for `pnpm dev` and for the conversation to load in the app.",
  items: [
    {
      name: ".env",
      state: existsSync(join(root, ".env"))
        ? "ready"
        : process.env.CPK_INTELLIGENCE_API_KEY
          ? "ready"
          : "missing",
      fix: "cp .env.example .env",
    },
    local(
      "CPK_INTELLIGENCE_API_KEY",
      "npx copilotkit@latest login && npx copilotkit@latest project select  (then paste the key into .env)",
    ),
    local(
      "CPK_TELEMETRY_ID",
      "written by `npx copilotkit@latest project select`; keep the generated value",
      false,
    ),
  ],
});

sections.push({
  title: "Chat model",
  intro: "Answers in the conversation come from this endpoint.",
  items: [
    {
      name: "endpoint",
      state: model.state,
      note: model.note,
      detail: model.detail,
      fix: model.fix,
    },
  ],
});

if (!localOnly) {
  sections.push({
    title: "Store builds on GitHub Actions",
    intro: "Needed for the production profile and the `submit` job in release.yml.",
    items: [
      secret("EXPO_TOKEN", "https://expo.dev/settings/access-tokens -> Create token"),
      {
        name: "expo.extra.eas.projectId",
        state: projectId ? "ready" : "missing",
        fix: "npx eas-cli login && npx eas-cli init  (in apps/mobile, then commit app.json)",
      },
      {
        name: "build.production profile",
        state: hasProductionProfile ? "ready" : "missing",
        fix: "apps/mobile/eas.json is missing its production profile",
      },
      secret("EXPO_APPLE_ID", "the email of your paid Apple Developer account"),
      secret(
        "EXPO_APPLE_APP_SPECIFIC_PASSWORD",
        "https://appleid.apple.com -> Sign-In and Security -> App-Specific Passwords",
      ),
      secret(
        "EXPO_APPLE_TEAM_ID",
        "https://developer.apple.com/account -> Membership details -> Team ID",
      ),
      secret("EXPO_ASC_APP_ID", "App Store Connect -> your app -> App Information -> Apple ID"),
      secret(
        "PLAY_SERVICE_ACCOUNT_JSON",
        "Play Console -> Setup -> API access -> service account JSON key",
      ),
    ],
  });

  sections.push({
    title: "APK smoke test",
    intro: "Runs in Actions; without the key it only proves the APK reached the API.",
    items: [
      secret(
        "CPK_INTELLIGENCE_API_KEY",
        "npx copilotkit@latest login && npx copilotkit@latest project select",
      ),
    ],
  });
}

const glyph = {
  ready: "\u2714",
  local: "\u25d1",
  missing: "\u2718",
  optional: "\u00b7",
  unknown: "?",
  scripted: "\u00b7",
  unreachable: "\u2718",
  rejected: "\u2718",
  limited: "\u2718",
};
const note = {
  ready: "set",
  local: "in .env only",
  missing: "missing",
  optional: "not set (optional)",
  unknown: "unreadable",
};

let missing = 0;
for (const section of sections) {
  console.log(`\n${section.title}`);
  console.log(`  ${section.intro}`);
  for (const item of section.items) {
    if (
      item.state === "missing" ||
      item.state === "unreachable" ||
      item.state === "rejected" ||
      item.state === "limited"
    )
      missing += 1;
    console.log(`  ${glyph[item.state]} ${item.name.padEnd(34)} ${item.note ?? note[item.state]}`);
    if (item.detail) console.log(`      ${item.detail}`);
    if (item.state !== "ready" && item.fix) console.log(`      ${item.fix}`);
  }
}

if (!localOnly) {
  console.log(
    "\nSigning material (Android keystore, iOS certificate and profile) lives on Expo's servers;",
  );
  console.log(
    "create it once with `npx eas-cli credentials` in apps/mobile. It cannot be checked from here.",
  );

  if (repoSecrets === null) {
    console.log(
      `\nRepository secrets on ${repo ?? "origin"} could not be read with the current \`gh\` token;`,
    );
    console.log(
      "values shown as `in .env only` exist locally but may be absent from the repository.",
    );
    console.log(`Add them at https://github.com/${repo ?? "OWNER/REPO"}/settings/secrets/actions`);
  } else {
    console.log(
      `\nRepository secrets are read from https://github.com/${repo}/settings/secrets/actions`,
    );
  }
}

if (missing > 0) {
  console.log(
    `\n${missing} item${missing === 1 ? "" : "s"} still missing. See README.md, "Quick start".`,
  );
  process.exitCode = 1;
} else {
  console.log("\nEverything checked here is configured.");
}
