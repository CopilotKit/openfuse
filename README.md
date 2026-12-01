  <div align="center">

# MyMuse

**A personal agent with a browser, terminal, files, and work that keeps going. Compatible with any agent harness.**

Ask for an outcome. Follow the plan, review actions, and come back to the result.
Built with CopilotKit React Native for iOS, Android, and web.

[Quick start](#quick-start) · [Demo](#demo) · [Features](#features) · [Architecture](#architecture) · [Docs](docs/README.md) · [Contributing](CONTRIBUTING.md)

[![CI](https://github.com/CopilotKit/openfuse/actions/workflows/ci.yml/badge.svg)](https://github.com/CopilotKit/openfuse/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

<a href="https://trendshift.io/repositories/254992?utm_source=trendshift-badge&amp;utm_medium=badge&amp;utm_campaign=badge-trendshift-254992" target="_blank" rel="noopener noreferrer"><img src="https://trendshift.io/api/badge/trendshift/repositories/254992/daily?language=TypeScript" alt="CopilotKit%2Fmymuse | Trendshift" width="250" height="55"/></a>

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/CopilotKit/openfuse)

Clone this template and customize it however you want.

**[Building on MyMuse? Meet with the CopilotKit team →](https://www.copilotkit.ai/talk-to-an-engineer?ref=mymuse_hero)**

</div>

> **Alpha, for self-hosting and building on.** Open-ended reasoning, live Google accounts, and CopilotKit Rich Threads require their own configuration. See [what is verified](docs/VERIFICATION.md) and the [roadmap](ROADMAP.md).

## Demo

On iPhone, ask MyMuse to find interesting stories on Hacker News and summarize CopilotKit. On desktop, ask it to check the school-trip email, open the message, and research exhibits at Monterey Bay Aquarium. The agent shows email and browser results inline. **Take control** opens that same browser session when you need it.

The send arrow becomes a stop square inside the input pill while the agent replies, then switches back. Stopping keeps your draft intact. See the [recording notes](docs/DEMO.md) for the model setup and reproduction steps.

[Recording details and reproduction](docs/DEMO.md)

The [Jev aquarium-trip demo](docs/demos/jev-generative-ui.md) walks through a fictional school email, clarification choices, sourced exhibit cards, hands-on preference refinement, and a confirmed selection.

## What it is

MyMuse is a personal-agent application with an agent computer, visible work, and rich results. It runs its own server, task worker, and browser worker. You can inspect and change the source under the MIT license.

The computer combines **persistent Chromium and an optional Linux workspace**. The agent can browse public pages, run commands in its own container, work with files, and move PDFs between the computer and the app. You can open its browser or terminal and continue the work. Graphical desktops and autonomous checkout remain future work.

## Features

| Surface | What runs in this alpha |
| --- | --- |
| **Chat** | CopilotKit headless chat with streamed AG-UI events, mailbox search and reading, send/stop in one input pill, a visible follow-up queue, retained drafts, delegated tasks, and inline email, browser, PDF, plan, and finance cards. |
| **Agent computer** | Persistent browser profiles and takeover console; optional isolated Linux terminal, saved command receipts, editable workspace files, and PDF transfer. |
| **Activity** | Durable task plans, progress, input requests, pause/resume/cancel/retry, approvals, and saved receipts. SQL leases recover interrupted work. |
| **Ideas** | Suggestions with source evidence; edit, accept, or dismiss. Sent replies and completed matching work are excluded. |
| **Goals & Tracking** | Goals and milestones; recurring public-page checks for changes, text availability, or USD price thresholds, with deduplicated alerts and failure backoff. |
| **Documents** | Email attachment → PDF → requested form values → filled copy → reviewed reply → receipt. Native/web PDF viewing, paging, zoom, supported fields, and sharing. |
| **Finance** | Import transaction CSV to create a spending summary with categories, transactions, and a savings-goal action. |
| **Gmail & Calendar** | Google OAuth adapters, complete mail threads, drafts/attachments, calendar discovery, and reviewed event creation/update/deletion. Live credentials required. |
| **Personal context** | Editable name, tone, avatar, and memories. Background-update preferences and durable in-app notifications. |
| **Rich Threads** | CopilotKit Intelligence persistence in every mode, with a stable main conversation, side chats, renaming, archiving, restoring, and replay. A server-only project key is required. |

The [feature inventory](docs/FEATURES.md) describes implemented capabilities and planned extensions. Health/bank/social connectors, device push, voice, generated executable tools, and automatic reservations/payments are on the [roadmap](ROADMAP.md).

## Quick start

**Requirements:** Node 24 LTS, pnpm 11.19.0, and a CopilotKit Intelligence project key. The local sample app needs no model, Google account, or Docker.

```sh
git clone https://github.com/Hamza35779/openmuse.git openmuse
cd openmuse
```

Your clone's `origin` points at your fork ([Hamza35779/openmuse](https://github.com/Hamza35779/openmuse)). Add the original project as `upstream` so you can pull in its changes:

```sh
git remote add upstream https://github.com/CopilotKit/openfuse.git
```

Enable the pinned package manager, install, and configure the environment:

```sh
corepack enable
corepack prepare pnpm@11.19.0 --activate
pnpm install --frozen-lockfile
cp .env.example .env
pnpm check:setup
```

`pnpm check:setup` lists which credentials this checkout already has and which are still missing, without printing any values (`--local-only` stops after the local section). On a fresh clone it reports the missing Intelligence key; add that next. If `corepack` is unavailable, install the pinned version directly with `npm install -g pnpm@11.19.0`. With `nvm` or `fnm` on macOS or Linux, `nvm install 24` (or `fnm install 24`) selects the required Node release.

### Get a CopilotKit Intelligence key

Rich Threads keep conversations in CopilotKit Intelligence, so the API needs a project key in every mode. The no-cost Developer plan is enough for local work, and the sample workspace needs nothing else — no model, Google account, or Docker.

```sh
npx copilotkit@latest login           # opens browser sign-in
npx copilotkit@latest project select  # writes CPK_INTELLIGENCE_API_KEY and CPK_TELEMETRY_ID to .env
pnpm check:setup                      # both now report as set
```

Both values are server-side secrets: they stay in `.env`, which is gitignored. The CLI also writes `.copilotkit/project.json` to remember which project this checkout belongs to; that directory is gitignored too, and no key belongs in a client build or in `EXPO_PUBLIC_*`. The API refuses to start without a key and says so: `MyMuse requires CPK_INTELLIGENCE_API_KEY`. When you deploy, set the same two variables on the API server — see [CopilotKit Rich Threads](#copilotkit-rich-threads).

### Run the sample workspace end to end

```sh
pnpm dev      # API on http://localhost:8787
pnpm dev:web  # UI on http://localhost:8081, in a second terminal
```

Open [localhost:8081](http://localhost:8081). To confirm the conversation store works before touching the UI:

```sh
curl -s localhost:8787/api/health
token=$(curl -s -X POST localhost:8787/api/session -H 'content-type: application/json' -d '{}' \
  | node -pe 'JSON.parse(require("fs").readFileSync(0)).token')
curl -s localhost:8787/api/main-thread -H "authorization: Bearer $token"
```

A working setup answers `{"ok":true,…,"mode":"sample"}` and then `{"threadId":"…","existing":true}`. If `/api/main-thread` returns 502 “Main conversation is unavailable”, the server started but Intelligence rejected the key — it is revoked, mistyped, or belongs to a different project. The API log shows a `401` from that call at the same moment (the smoke test logs it as `CLERK_TOKEN_INVALID`), and the Chat screen shows the same message instead of the conversation. Correct the key in `.env`, restart `pnpm dev`, and the request succeeds.

For a native client, run `pnpm --dir apps/mobile android` or `ios`; an Android emulator reaches the API at `10.0.2.2:8787` by default, and `EXPO_PUBLIC_API_URL` points a device build at any reachable server.

### Work on your own copy

Commit and push to your own fork:

```sh
git add -A
git commit -m "Describe the change"
git push origin main
```

Pull in changes from the original project without changing your remote:

```sh
git fetch upstream
git merge upstream/main
git push origin main
```

### Try it

1. In Chat, send **“Complete the permission slip”**. Open the task, supply fictional form values, inspect the saved PDF, and review the prepared reply. This writes only to the local mailbox.
2. In **Goals → Track**, create a built-in availability watch, then change the built-in test page to trigger an alert.
3. In **Menu → Delegate task → Finance**, use **Try example transactions** to create an interactive spending tracker.
4. Start the [browser worker](#browser-worker) and configure a model, then ask **“Check out Hacker News for cool stuff”** or **“Summarize copilotkit.ai”**. Follow the browser inline and use **Take control** to open its session. For a model-free version of this flow, follow the [AI Mock demo setup](docs/DEMO.md#run-the-agent-browser-demo).

For iOS or Android, use `pnpm --dir apps/mobile ios` or `pnpm --dir apps/mobile android`. Xcode or Android tooling is required. The PDF reader needs an Expo development build; use [native setup](apps/mobile/README.md).

## Installable apps

Both desktop and mobile builds are clients for an API server, so the address is compiled into the client: `EXPO_PUBLIC_API_URL` at build time, defaulting to `http://localhost:8787` (`10.0.2.2:8787` on an Android emulator). A build made with the default only works next to a local server — a phone or another computer needs a build that points at a reachable URL.

For builds from GitHub Actions, set a repository **variable** (not a secret) under **Settings → Secrets and variables → Actions → Variables**: `MYMUSE_API_URL=https://your-api.example.com`. The desktop, Android and iOS jobs pass it to the bundle step, and leaving it unset keeps the localhost default. Local builds use the environment variable directly, for example `EXPO_PUBLIC_API_URL=http://192.168.1.20:8787 pnpm build:desktop:linux`.

### Desktop (Windows, macOS, Linux)

The desktop app wraps the web client in an Electron shell (`apps/desktop`).

```sh
pnpm build:desktop:win    # NSIS installer, portable .exe, .msi
pnpm build:desktop:mac    # .dmg and .zip
pnpm build:desktop:linux  # .AppImage and .deb
```

Artifacts land in `apps/desktop/release`. Run each target on its own operating system: `.msi` and `.dmg` cannot be produced elsewhere, while the `.exe` targets also build on Linux with Wine and Xvfb (`xvfb-run -a pnpm --dir apps/desktop exec electron-builder --win nsis portable`). Builds are unsigned unless you provide signing credentials, so Windows SmartScreen and macOS Gatekeeper warn on first launch. Installers are also attached by the [Release workflow](#github-actions-builds). See [apps/desktop/README.md](apps/desktop/README.md).

### Android and iOS

Mobile installers are built with [EAS Build](https://docs.expo.dev/build/introduction/) using `apps/mobile/eas.json`.

```sh
npx eas-cli login
npx eas-cli init          # links the project and writes extra.eas.projectId
pnpm build:apk            # preview profile: installable .apk
pnpm build:ipa            # preview profile: installable iOS build
```

Both commands print a download link when the cloud build finishes. iOS builds need an Apple Developer account and a registered device; EAS prompts for credentials on the first run. For store submissions use `pnpm --dir apps/mobile dist:store`, which builds an Android App Bundle and an App Store IPA. To point a cloud build at your server, add `"env": { "EXPO_PUBLIC_API_URL": "https://your-api.example.com" }` to the chosen profile in `apps/mobile/eas.json`.

EAS needs an Expo account and Apple credentials. The release workflow therefore builds the same two formats on GitHub runners instead, with no account required: `expo prebuild` generates the native projects, Gradle builds an APK signed with the debug keystore, and Xcode builds an unsigned `.ipa`. The APK installs by sideloading (allow installs from unknown sources). The `.ipa` has to be re-signed with your Apple developer certificate and provisioning profile before a device accepts it — use Xcode, or `codesign`/`fastlane sigh` with your profile. Use EAS when you want store-ready, Apple-signed builds.

### GitHub Actions builds

Run **Actions → Release → Run workflow**, or push a `v*` tag. The desktop matrix (Windows, macOS) and a Linux job for the `.AppImage` and `.deb` build in parallel with an Android APK via Gradle and an iOS `.ipa` via Xcode on a macOS runner, and a final job uploads them as workflow artifacts.

A tag run additionally creates the [GitHub Release](https://github.com/Hamza35779/MyMuse/releases) for that tag and attaches every file built in the run (`.exe`, `.msi`, `.dmg`, `.zip`, `.AppImage`, `.deb`, `.apk`, `.ipa`), so the version becomes downloadable from the Releases page. The last job of a run lists what it published.

No repository secrets are required for those files: the mobile jobs generate their native projects locally with `expo prebuild` instead of calling EAS. The resulting APK is signed with the debug keystore and the `.ipa` is unsigned, so re-sign it with your Apple certificate before installing on a device. Add the `MYMUSE_API_URL` repository variable first if the app should talk to a hosted server rather than a local one.

### Store signing

The `production` profile in `apps/mobile/eas.json` builds an Android App Bundle and an App Store IPA with EAS-managed credentials (`"credentialsSource": "remote"`), and `submit.production` uploads them — Android to the Play internal track, iOS to App Store Connect. Both need accounts and signing material, so they run on your Expo, Apple and Google Play accounts, not on this repository.

One-time setup:

1. `npx eas-cli login`, then `npx eas-cli init` in `apps/mobile`, and commit the `extra.eas.projectId` it writes into `app.json`.
2. `npx eas-cli credentials` in `apps/mobile` and let EAS generate the Android keystore and the iOS distribution certificate and provisioning profile for `app.mymuse.mobile`. They stay on EAS servers; never commit them.
3. Add these repository secrets under **Settings → Secrets and variables → Actions**:

| Secret | Value |
| --- | --- |
| `EXPO_TOKEN` | A token from <https://expo.dev/settings/access-tokens>. |
| `EXPO_APPLE_ID` | Your Apple Developer account email. |
| `EXPO_APPLE_APP_SPECIFIC_PASSWORD` | An app-specific password from <https://appleid.apple.com>. |
| `EXPO_ASC_APP_ID` | The numeric Apple ID of the app in App Store Connect. |
| `EXPO_APPLE_TEAM_ID` | Your Apple Developer team ID. |
| `PLAY_SERVICE_ACCOUNT_JSON` | The Play Console service-account JSON, with release permission on the app. |

`pnpm check:setup` reports which of these secrets the repository already has, which are missing, and where each one comes from (it needs `gh` with admin access to read them; a local `.env` value counts as “in .env only”).

A tag run then builds the signed bundle and IPA, attaches `MyMuse-<tag>-store-android.aab` and `MyMuse-<tag>-store-ios.ipa` to the release, and submits each build by ID. The jobs skip with a notice while `EXPO_TOKEN` or `extra.eas.projectId` is missing, and each store upload only runs when its own secrets are present, so Android can ship before Apple is set up.

To check the APK actually runs, run **Actions → APK smoke test**. It builds the APK from the checkout, boots an Android 14 emulator, installs and launches it, then starts the sample API on the runner behind a logging proxy (`10.0.2.2:8787` inside the emulator is the runner's loopback) and fails unless the app opens a session by calling `POST /api/session`. Add a `CPK_INTELLIGENCE_API_KEY` repository secret and the run also loads the real conversation store; without it the server starts with a placeholder key and only proves that the APK reached the API. The screenshot, logcat, and request log are kept as the `apk-smoke-evidence` artifact.

## Deploy on Render

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/CopilotKit/openfuse)

[render.yaml](render.yaml) deploys three services: the API, the web app, and a private browser. The API answers `/` with JSON, so the UI is its own static site.

### First run

1. Click **Deploy to Render**. Wait until `mymuse-api`, `mymuse-web`, and `mymuse-browser` are live.
2. On `mymuse-api`, open **Environment** and copy `MYMUSE_ACCESS_KEY`.
3. Open the `mymuse-web` URL and sign in with that key.
4. Send a message.

The deploy form asks for three values you provide. Render generates the other two.

| Variable | Set by | If it is missing |
|---|---|---|
| `CPK_INTELLIGENCE_API_KEY` | You. Run `npx copilotkit@latest login`, then `npx copilotkit@latest project select`. Keep it on the server. | Chat cannot open a thread. |
| `CPK_TELEMETRY_ID` | You. Keep the identity generated by the same project selection. | Runtime usage cannot be attributed to the Intelligence signup account. |
| `OPENAI_API_KEY` | You. Used by the default `openai/gpt-5`. Change `MODEL` and supply the matching provider key for Anthropic or Google. | The model call fails. |
| `MYMUSE_ACCESS_KEY` | Render | You cannot sign in. |
| `TOKEN_ENCRYPTION_KEY` | Render | The API refuses to start in live mode. |

Health check: `https://<mymuse-api>/api/health`.

### Services

| Service | Plan | What it runs |
|---|---|---|
| `mymuse-api` | Standard, with a 1 GB disk at `/var/data` | The Hono API and the in-process task worker. `DATA_DIR` is `/var/data/mymuse`. |
| `mymuse-web` | Static site | The Expo web export. `EXPO_PUBLIC_API_URL` is baked in at build time. |
| `mymuse-browser` | Private service, Standard, 1 GB disk at `/data` | Playwright and Chromium. The API calls it on the private network. |

**Standard** is the smallest plan that stays up. At 512 MB the process runs out of memory before it binds a port, because PGlite loads an embedded Postgres build.

**The disk** holds the database, PDFs, and the signing key. A redeploy without it wipes that data. Chat threads are stored by CopilotKit Intelligence, so a thread can still load after you sign back in even when the disk was never attached.

**Live mode** is required. Render binds `0.0.0.0`, and sample mode rejects any host that is not loopback. The Blueprint sets `WORKSPACE_MODE=live`.

**Browsing is included, and you can take it out.** `mymuse-browser` is a private service, so it has no public URL. The API reaches it at `http://mymuse-browser:8790` with a token Render generates. If the private hostname is not `mymuse-browser`, set `BROWSER_WORKER_URL` to `http://<that-host>:8790`. To deploy without it, delete the `mymuse-browser` service and the `BROWSER_WORKER_URL` and `WORKER_TOKEN` entries on `mymuse-api`. Chat, drafts, and tasks still run. Page reads, screenshots, and **Take control** do not.

The Docker computer and Google mail or calendar need the setup in the sections below. This Blueprint does not start them.

## Configure the agent and Google

Copy the commented settings in [.env.example](.env.example) into your private `.env`:

1. Set `AGENT_BACKEND=model`, `MODEL=provider/model-id`, and the matching provider key. CopilotKit supports the configured OpenAI, Anthropic or Google provider. Fictional data can still be used with a real model. Provider keys stay on the server. For a free model, see [Run a model on this machine](#run-a-model-on-this-machine) or [Run on a free hosted model](#run-on-a-free-hosted-model).
2. Create or select a CopilotKit Intelligence project with `npx copilotkit@latest login` and `npx copilotkit@latest project select`. Keep the generated `CPK_INTELLIGENCE_API_KEY` on the server.
3. For personal mail/calendar, set `WORKSPACE_MODE=live`, the generated `CPK_INTELLIGENCE_API_KEY`, a random `MYMUSE_ACCESS_KEY` of at least 24 characters, and `TOKEN_ENCRYPTION_KEY` containing 32 random bytes encoded as base64. Restart the API.
4. Configure a Google OAuth web client with Gmail and Calendar APIs enabled. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`; register `${PUBLIC_API_URL}/api/google/callback` as its redirect URI. Configure consent/test-user access in your Google project.
5. Open **Apps → Gmail** (or **Google Calendar**), connect read access, and grant write access when needed. Every send or calendar change still requires its own stored review. Changing/disconnecting the account invalidates pending connection-bound work.

Google credentials are encrypted at rest. File URLs and browser consoles use short-lived signatures. This deployment uses one owner protected by a shared access key; it is not a multi-tenant authentication system. Use HTTPS and restricted network access for a remote host. Keep the default local-data mode on loopback.

### Run a model on this machine

No key, no account, no billing: the chat can run against a model that lives on your computer.

```sh
pnpm model:local --write-env   # start the local server, download a model, update .env
pnpm dev                       # restart the API to pick up the new .env
```

The script uses [Ollama](https://ollama.com/download) and downloads `qwen2.5:1.5b` by default; pass `--model qwen2.5:7b` (or any model you have downloaded) for better answers if your machine has the memory. Without `--write-env` it only checks the setup and prints the values to add. Any OpenAI-compatible local server works too — LM Studio on port 1234, llama.cpp, vLLM — by setting `OPENAI_BASE_URL`, `OPENAI_CHAT_COMPLETIONS=true` and any non-empty `OPENAI_API_KEY`.

Sizing: the MyMuse system prompt is long, so replies cost a few thousand prompt tokens before the first word. A 1.5B model on two CPU cores takes a couple of minutes per reply; on a normal laptop expect seconds. Below roughly 3B parameters answers get noticeably shallow. Local models do not get tool calls as reliably as hosted providers, so delegated tasks and Google work may be worse than with a paid model.

### Run on a free hosted model

A server, a phone or a deployed instance cannot reach `127.0.0.1`, so the local model only works on the machine it runs on. For everywhere else, point the app at a free hosted model. Both options below need a key, but the free tiers need no payment method.

```sh
pnpm model:hosted --provider openrouter --key sk-or-...   # free ":free" models
pnpm model:hosted --provider google --key AIza...         # Gemini free tier
```

The script checks the key, picks a model that is currently free, sends it one test message, and prints the variables to set; add `--write-env` to write them to `.env`. Free keys: [OpenRouter](https://openrouter.ai/settings/keys) or [Google AI Studio](https://aistudio.google.com/apikey).

For a deployed instance, set the same variables on the host instead of in `.env`, for example on Render under **Environment**:

| Variable | Value |
| --- | --- |
| `AGENT_BACKEND` | `model` |
| `MODEL` | `openai/recursive/flint-v1.0:free` (OpenRouter) or `google/<model>` (Gemini) |
| `MODEL_FALLBACKS` | optional, comma-separated: the next free models to try when this one is rate-limited |
| `OPENAI_API_KEY` | the OpenRouter key, server-side only |
| `OPENAI_BASE_URL` | `https://openrouter.ai/api/v1` |
| `OPENAI_CHAT_COMPLETIONS` | `true` |

Gemini needs `GOOGLE_API_KEY` and no base URL. Free tiers are rate limited per day and their model IDs change: `pnpm model:hosted` always picks one that is free right now, and writes the other free models it found into `MODEL_FALLBACKS`. A shared free pool often answers HTTP 429 for one model while another still works, so when the primary is rate-limited before it has replied the server retries the fallbacks in the order listed and keeps the run going. `pnpm check:setup` sends one minimal request and reports whether the configured endpoint actually answers.

## Public web search

Web search is enabled by default. Set `WEB_SEARCH_ENABLED=false` on the API and any separate task worker to disable it. With a configured model, delegated tasks and built-in model chat (`AGENT_BACKEND=model`) use [Parallel's free, keyless Search MCP](https://docs.parallel.ai/integrations/mcp/search-mcp) as their built-in search provider. Ask, for example, “Find the official CopilotKit React Native setup instructions and cite the sources.” Results include source URLs and excerpts; delegated tasks save them as evidence. Scripted sample chat and external AG-UI conversations keep their existing tools.

Search sends model-generated queries and context, which may include information from your conversation or task, plus a random per-chat/task session identifier to Parallel. See [Parallel's privacy policy](https://parallel.ai/privacy-policy). Free access is rate limited; failures are reported without a paid fallback. Stopping chat or interrupting a task cancels its search.

## Browser worker

Set `BROWSER_WORKER_URL=http://127.0.0.1:8790` and a random `WORKER_TOKEN` of at least 32 characters in `.env`.

```sh
pnpm --dir apps/worker exec playwright install chromium
pnpm dev:browser
```

Or use `docker compose --env-file .env -f infra/compose.yaml up --build -d`. The same token must reach the API and worker. Sessions have persistent Chromium profiles; the app can open a live screenshot console and import PDF downloads. Agent tools can read public pages and hand interactive work to the person. [Worker setup and boundaries](apps/worker/README.md).

## Persistence and operation

### Linux terminal and workspace

Build the computer image, enable it on the API, then open **Computer → Terminal → Start computer**:

```sh
docker build -t mymuse-computer:local apps/computer
COMPUTER_ENABLED=true pnpm dev
```

The API needs access to the Docker CLI and engine. Commands run in a nonroot container with no host-directory mounts or credentials. A named `/workspace` volume retains files when stopped. Terminal networking is disabled; public web access uses the browser worker. Commands have a 30-second limit and saved output/exit receipts. **Files** supports folders, text editing, and PDF transfer to/from Documents. This is a Linux container, not a full operating-system VM. [Setup, Colima option, and boundaries](docs/COMPUTER.md).

### Application storage

By default, embedded PGlite, documents and the signing key live in `.mymuse/`; browser profiles live in `.mymuse/browser-profiles/`. Keep that directory private and back it up. The API hosts the task worker. The host must remain running for background work.

For a separate task worker, configure the same `DATABASE_URL`, secrets and shared `DATA_DIR` for both processes, then set `TASK_WORKER_ENABLED=false` on the API and run `pnpm dev:worker`. PGlite cannot be opened by separate processes. Production commands are `pnpm build:server`, `pnpm start` and `pnpm start:worker`. Run one API instance; task workers coordinate through SQL leases.

No hidden retry occurs after an uncertain external write. Review its provider outcome before creating a replacement. Pausing/cancelling prevents subsequent task steps; an already approved in-flight provider request may finish.

## CopilotKit Rich Threads

Every deployment requires `CPK_INTELLIGENCE_API_KEY` on the API server for CopilotKit Intelligence conversation persistence and replay. Create or select a project with `npx copilotkit@latest login` and `npx copilotkit@latest project select`, set the generated server-only key, and restart the API. The native menu uses `useThreads`; rich tool results link back to saved tasks, documents, and browser sessions.

Intelligence is a separate service and is not included in this repository's MIT license. No project key is shipped. [Configuration and validation boundaries](docs/RICH-THREADS.md).

## Signup and runtime tracking

The CopilotKit SDK sends runtime telemetry through the shared CopilotKit sink to PostHog with `accessibility_title: "MyMuse"`. Telemetry defaults to full capture; explicit SDK opt-outs and sampling settings take precedence. Keep the CLI-generated `CPK_TELEMETRY_ID` alongside the server-only project key when deploying. Intelligence records completed account signups separately; MyMuse runtime usage can be joined to those accounts after the sink resolves the identity. [Setup, opt-out and PostHog validation](docs/TELEMETRY.md).

## Architecture

```mermaid
flowchart TD
  Client[Expo / React Native / Web] -->|AG-UI and authenticated API| API[Hono + CopilotKit runtime]
  API --> Tasks[Durable task worker]
  API --> Threads[CopilotKit Intelligence required in every mode]
  API --> Store[(PGlite or PostgreSQL)]
  Tasks --> Store
  Tasks --> Review[Stored action review]
  Review --> Google[Gmail / Calendar adapters]
  Tasks --> Browser[Chromium worker + persistent profiles]
  API --> Browser
  API --> Computer[Optional Docker Linux computer]
  Tasks --> Computer
  Computer --> Volume[(Persistent workspace volume)]
  Tasks --> Files[PDF files + structured artifacts]
  API -. future adapter .-> OpenBot[OpenBot]
```

| Directory | Purpose |
| --- | --- |
| `apps/mobile` | Shared iOS, Android, and web UI with CopilotKit headless hooks. |
| `apps/server` | API, CopilotKit runtime, identity boundary, task engine, reviews, files, and persistence. |
| `apps/worker` | Token-protected Playwright browser service with persistent profiles. |
| `apps/computer` | Nonroot Linux image, bounded filesystem helper, and real container verification. |
| `packages/domain` | Shared types and request validation. |
| `packages/integrations` | Google and browser protocol adapters. |
| `packages/backends` | Optional OpenBot HTTP adapter and its identity boundary. |
| `tests` | Workflow, runtime, persistence, provider-contract, and authorization tests. |

### OpenBot compatibility

MyMuse's native client and personal-agent workflows are independent of OpenBot. The disabled OpenBot adapter is pinned and contract-tested against upstream interfaces. Live user/session bridging, routine mapping, and computer backend wiring remain future work. OpenBot's Intelligence runtime is not a raw AG-UI endpoint. [Integration contract](docs/OPENBOT-INTEGRATION.md).

## Development

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:batched   # one test file per process; use when the parallel runner is killed
pnpm build:server
pnpm build:web
pnpm build:ios
pnpm build:android
pnpm --dir apps/worker typecheck
pnpm test:browser
pnpm test:computer
```

Platform build scripts export JavaScript/Hermes bundles; they do not produce signed app binaries. Use the [installable app builds](#installable-apps) for those. Browser checks use controlled HTTP fixtures; the local check requires installed Chromium, and the container check requires Docker and registry access to build its image. CI also exercises the browser and Linux computer containers. See [contribution guidance](CONTRIBUTING.md) and [verification results](docs/VERIFICATION.md).

## Contributing and license

Issues and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md), [ROADMAP.md](ROADMAP.md), and the [security policy](SECURITY.md).

MIT licensed. Built by CopilotKit. Its original interface and fictional assets are included. Website, email, and document content supplies evidence, not permission to act.
