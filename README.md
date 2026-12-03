<p align="center">
  <img src="assets/logo.png" alt="Dowser" width="120" height="120">
</p>

<h1 align="center">Dowser</h1>

<p align="center">A self-hosted, human-in-the-loop outreach assistant that finds B2B prospects on LinkedIn, researches them with AI and drafts personal messages for your approval.</p>

> [!WARNING]
> **Read before use.** Dowser is provided for educational and research purposes.
>
> - The [LinkedIn User Agreement](https://www.linkedin.com/legal/user-agreement) prohibits the use of bots and other automated methods to access the service, send messages or scrape data. Using this software can lead to your LinkedIn account being restricted or permanently banned.
> - You are solely responsible for how you use it and for any consequences. The authors accept no liability.
> - This project is not affiliated with, endorsed by or sponsored by LinkedIn Corporation.
> - Dowser stores and processes personal data (names, job titles, profile text, messages). If you run it, you are the data controller and must meet your obligations under the GDPR, the Turkish KVKK (Law No. 6698) or any other data protection law that applies to you, including having a lawful basis, informing data subjects and honouring deletion and opt-out requests.

## How it works

Dowser runs on your own server. Every step that contacts a person can be routed through a human approval queue.

1. **Find.** A campaign defines target titles, industries, locations, company sizes and keywords. The worker runs LinkedIn searches in an isolated browser and stores matching people and companies. A campaign can also hold a list of target companies to search inside.
2. **Research.** The AI service runs `claude -p` with web search to read each company's website, job ads and news, and records buying signals and a fit score.
3. **Score.** Each person is scored against your knowledge file and the campaign (role, company fit, campaign fit, reach). People below the campaign's threshold are set aside.
4. **Draft.** For qualified people the AI writes a connection note, a first message and follow-ups, using the profile, the company research and your campaign guidance.
5. **Approve.** Drafts land in the approval queue. You edit, approve, reject or ask for a rewrite. In approval mode nothing is sent without a click.
6. **Send.** Approved invites and messages are sent within working hours, daily limits and randomised delays.
7. **Classify.** Replies are read from the inbox and classified (interested, question, referral, later, not interested, other). A suggested reply is drafted and always needs approval. Opt-outs are blacklisted and pending follow-ups are cancelled.

## Features

- Campaigns with search filters, a message sequence (invite note, first message, follow-ups) and per-step guidance for the AI
- Customer and partner (reseller) campaigns, with one active contact per company for partner campaigns
- Company research with web search and fetch, buying signals and competitor detection
- Prospect scoring with a per-criterion report and risks
- Approval queue with bulk approve, edit, reject and rewrite
- Inbox view, reply classification and hot lead alerts (optional Telegram notification)
- Blacklist for companies, people and domains
- Multiple LinkedIn accounts, each in its own Chromium profile with a noVNC view for login and live monitoring
- Live activity feed and dashboard funnel
- Daily AI call and cost budget

The web interface is currently in **Turkish**. The AI prompts are also written in Turkish; generated messages can be in Turkish, English or German per campaign.

## Safety controls

| Control | Default | Where |
|---|---|---|
| Dry run: the worker does everything except press "Send" | on (`DRY_RUN=true`; only the exact value `false` disables it) | `.env` |
| Approval mode for new campaigns | on | campaign settings |
| Warm-up: reduced limits for the first days of an account | 14 days at 50% | Settings |
| Daily limits | 15 invites (80 per week), 30 messages, 80 profile views, 15 searches | Settings |
| Random delay between actions | 45 to 240 seconds | Settings |
| Working hours | Monday to Friday, 09:00 to 18:00 | Settings |
| Auto-stop on checkpoint, captcha, restriction warning or lost session | always | worker |
| Auto-stop after 5 unexpected errors in a row | always | worker |
| Drafts that break a rule go to the queue even in auto mode (invite note too long, unknown link, possible price) | always | AI service |
| Follow-ups cancelled as soon as the person replies | always | worker |

Dry run is not a read-only mode: searches and profile visits really happen on LinkedIn, and messages are typed into the message box and then deleted. Start with `DRY_RUN=true`, check the activity feed and screenshots, then undo the dry-run sends from Settings before going live.

## Architecture

| Service | Role | Port |
|---|---|---|
| `web` | Next.js 15 interface: dashboard, approval queue, campaigns, inbox, settings | 127.0.0.1:3000 |
| `worker` | LinkedIn driver (Playwright over CDP): search, profile and company reading, invites, messages, inbox, acceptance checks | none |
| `ai` | node-cron scheduler running `claude -p` for research, scoring, drafting and reply classification | none |
| `browser` | One Chromium and noVNC slot per LinkedIn account | 127.0.0.1:6080-6099 |
| `postgres` | PostgreSQL 16 | internal |
| `migrate` | One-off job: applies the Prisma schema and creates the first admin user | none |

```
apps/web         Next.js interface
apps/worker      LinkedIn driver (Playwright -> CDP -> browser container)
apps/ai          claude -p orchestrator, prompts/, knowledge/
packages/db      Prisma schema and client
packages/shared  Limits, labels, zod schemas, shared helpers
docker/          Dockerfiles and the browser container
```

Stack: npm workspaces, Next.js 15, React 19, Tailwind CSS 4, Prisma 6, PostgreSQL 16, Playwright (core), node-cron, Vitest, Docker Compose.

## Quick start

Requirements: Docker with Compose, and an Anthropic API key or a Claude subscription token for the AI service.

```bash
git clone <repository-url> dowser && cd dowser
cp .env.example .env
# Set every password, SESSION_SECRET and ANTHROPIC_API_KEY (or CLAUDE_CODE_OAUTH_TOKEN)
cp apps/ai/knowledge/knowledge.example.md apps/ai/knowledge/company.md
# Describe your company, offerings, senders and references in company.md
docker compose up -d --build
```

Then:

1. Open http://localhost:3000 and sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
2. Go to **LinkedIn Bağlantısı** (LinkedIn connection) and log in inside the embedded browser. The worker detects the session within a few minutes.
3. Optionally check the selectors with read-only probes:
   ```bash
   docker compose exec worker npm run probe -w @dowser/worker -- session
   docker compose exec worker npm run probe -w @dowser/worker -- profile https://www.linkedin.com/in/<someone>/
   ```
4. Create a campaign, activate it and start the bot from the LinkedIn connection screen. The warm-up period starts on the first run.

All ports are bound to localhost. For remote access use an SSH tunnel (`ssh -L 3000:localhost:3000 -L 6080:localhost:6080 server`) or an HTTPS reverse proxy with extra authentication for noVNC. Behind HTTPS set `COOKIE_SECURE=true` and point `NOVNC_URL_TEMPLATE` at the public address.

### Local development

```bash
npm install
npx prisma generate --schema packages/db/prisma/schema.prisma
docker compose up -d postgres          # or a local PostgreSQL
# point DATABASE_URL in .env at localhost
npm run db:push && npm run db:seed
npm run dev:web
npm test && npm run typecheck
```

## Configuration

### Environment

All settings live in `.env` (see [`.env.example`](.env.example)). The most important ones:

| Variable | Purpose |
|---|---|
| `DRY_RUN` | `true` simulates every invite and message. Only `false` enables sending. |
| `ANTHROPIC_API_KEY` / `CLAUDE_CODE_OAUTH_TOKEN` | Credentials for `claude -p` |
| `AI_MODEL_RESEARCH`, `AI_MODEL_SCORE`, `AI_MODEL_DRAFT`, `AI_MODEL_CLASSIFY` | Model per task (`opus`, `sonnet`, `haiku`) |
| `ALLOWED_LINK_DOMAINS` | Comma separated domains that may appear in auto-approved messages. Any other link sends the draft to the queue. |
| `KNOWLEDGE_FILE` | Optional path to the knowledge file |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Optional hot lead notifications |
| `TZ` | Time zone for schedules and working hours |

Limits, working hours, the meeting link and the daily AI budget are edited in the **Ayarlar** (Settings) screen.

### Knowledge file

The AI knows only what the knowledge file tells it about your company. It is appended to the system prompt of every `claude -p` call.

- `apps/ai/knowledge/company.md` is your real file. It is ignored by git.
- If it does not exist, `apps/ai/knowledge/knowledge.example.md` (a fictional e-commerce SaaS company, Acme Commerce) is used and a warning is logged.
- `KNOWLEDGE_FILE` overrides both.

Keep the section headings of the example: the prompts in `apps/ai/prompts/` refer to them (senders, offerings, references, ideal customer profile, partner campaigns, writing rules). A campaign's **offering** field and the AI's suggested offering are free text and should match an offering name in this file. Leave the campaign field empty to let the AI choose per person.

### Target company lists

A campaign can search for decision makers inside a fixed list of companies (`Company` and `CampaignTarget` tables, with an optional `managerName` and raw `sourceData` per company). There is no importer yet; rows have to be inserted into the database directly, for example with a small Prisma script or SQL. A CSV importer is on the roadmap.

## Roadmap

- English localization of the interface and prompts
- CSV import for target companies and prospects
- Sales Navigator search links
- Prisma migrations instead of `db push`
- Per-person data export and deletion to support data subject requests

## License

[Apache License 2.0](LICENSE). Copyright 2026 The Dowser Authors.
