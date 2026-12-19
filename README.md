# Rally: the group-chat butler that knows when to shut up

Rally lives in your iMessage group chats. Say "Rally, dinner Friday?" (or "Rally 周五吃饭") and it posts 2-3 options as a native iMessage poll, nudges whoever hasn't voted (one at a time), locks the winner with a calendar link, and reminds everyone on the day. If nobody asks, it stays quiet unless a plan is clearly forming.

Built for Merry Shipmas 2026: **Linq "One Text Away"** (main challenge) + **Nebius "Run it on open models"** (power-up).

- Companion page: `/` (no login, one-tap `sms:` START button above the fold, live redacted mirror, live Nebius badge)
- Health: `GET /api/health`
- Linq webhook: `POST /api/linq/webhook`
- Test the brain without iMessage: `POST /api/brain`
- Redacted 5-turn mirror: `GET /api/turns`
- Calendar file: `GET /api/ics/{planId}`
- Nudges and reminders: `GET /api/cron` (Bearer `CRON_SECRET`)

## Share one plan between iMessage and WhatsApp

1. Ask Rally for two or more times in an iMessage chat or WhatsApp DM. The organizer sends **Rally share** before anyone votes. Each invite expires in 24 hours. Sharing again replaces the previous code.
2. Have friends DM Rally **JOIN <code>**. Treat the invite as private. Anyone with it can see the options and vote. Wait for all guests to join before voting. A plan can have up to 12 chats, including the original chat.
3. Vote by number in either app or via the original iMessage group poll. A normalized phone counts once even if it uses both apps. A WhatsApp username has its own identity. A majority or all votes closes the poll, with ties going to the first listed winner. The organizer can also send **Rally lock 2** or **Rally cancel**.
4. Each participating chat gets the winning option and the same calendar URL when a start time is known. **Rally status** recovers the result after a missed delivery or a closed WhatsApp reply window. **Rally leave** removes a guest. **Rally quiet** mutes shared updates and **Rally back** resumes them.
5. Optional text relay requires **Rally chat on** in each direct chat. Only **Rally say <text>** is relayed to other opted-in chats. **Rally chat off** stops it. Everyone opted in sees forwarded text via Rally. Ordinary conversation is never forwarded. Invites, shared votes, and relays skip the public mirror and model history. Original unshared proposals still appear in the redacted mirror.

### RSVP and headcount

When a time locks, Rally sends the calendar link and asks for **IN** or **OUT**. A vote selects a time. Attendance starts pending until each person responds. Send **IN +2** for yourself and two guests. The number after the plus sign counts extra guests (0–99). A new answer replaces your previous one. **IN** or **IN +0** means coming alone, and **OUT** removes your guests too. Guests count toward party size without adding voters or pending replies. For example, **IN +2** and **IN +1** give a party of five. The same syntax works in Chinese with **参加 +2**. **Rally headcount** shows the party size, including guests, plus declined and pending replies. **Rally status** includes the time and calendar link as well. Chinese commands include **参加**, **不参加** and **Rally 人数**.

This works in a single iMessage chat or across linked chats. A normalized phone counts once, including when it participates through both apps. Each change sends totals to connected chats, subject to mute, message caps and the WhatsApp reply window. Repeating an answer only acknowledges it in the originating chat. RSVP commands and totals bypass the model and public mirror. Leaving the last chat for an identity removes it from the headcount. Cancelling closes responses.

### Connect Linq WhatsApp

Use the [Linq sandbox](https://docs.linqapp.com/channel/whatsapp/getting-started/sandbox/) with its one linked test phone, or an eligible connected WhatsApp Business line. Register the HTTPS path `/api/whatsapp/webhook` for `message.received` through Linq's WhatsApp API. Save the API key as `LINQ_WHATSAPP_API_KEY` and the separate Standard Webhooks secret as `LINQ_WHATSAPP_WEBHOOK_SECRET`. Keep the iMessage endpoint and credentials unchanged. Configure a shared Upstash store and public base URL before deploying. Verify `whatsapp.bridge` at `/api/health`. This integration sends text within the 24-hour WhatsApp customer window and does not send paid templates. A single sandbox link is for testing only.

## Quick start

```bash
npm install
cp .env.example .env.local   # fill in the keys below
npm run dev                  # http://localhost:3000
npm test                     # vitest
npm run build
```

Expose your local server for Linq with any HTTPS tunnel (for example `ngrok http 3000`), or deploy to Vercel.

## Environment variables

| Variable | Required | What it is |
| --- | --- | --- |
| `LINQ_API_KEY` | yes | Linq Partner API token (dashboard.linqapp.com → Developer Tools → API Tokens) |
| `LINQ_WEBHOOK_SECRET` | yes | `whsec_…` signing secret of your webhook subscription. Without it the webhook returns 401 (set `RALLY_ALLOW_UNSIGNED=1` for local dev only) |
| `LINQ_PHONE_E164` | yes | Your Linq line, e.g. `+14156052249`. Drives the `sms:` START button |
| `LINQ_API_BASE` | no | Default `https://api.linqapp.com/api/partner/v3` |
| `NEBIUS_API_KEY` | yes | Nebius Token Factory key |
| `NEBIUS_BASE_URL` | no | Default `https://api.tokenfactory.nebius.com/v1` |
| `NEBIUS_MODEL_ID` | yes | Active model from the live catalog. Recommended: `deepseek-ai/DeepSeek-V4.1-Flash-1017-fast` |
| `NEBIUS_MAX_TOKENS` | no | Default 1200 (reasoning models think before the JSON) |
| `HASH_SECRET` | yes | Random secret for public ids (`openssl rand -hex 32`) |
| `MS_INGEST_KEY` | yes | Merry Shipmas ingest key (My Project → Connect your app). Server-side only |
| `MS_PROJECT_ID` | yes | Merry Shipmas project id (same panel) |
| `MS_PROJECT_SLUG` | yes | Project slug for the `/u.js` tag (`data-project`) |
| `MS_USERS_ENDPOINT` | no | Default `https://app.merryshipmas.com/api/v1/public/users` |
| `PUBLIC_BASE_URL` | recommended | Public https origin, used in `.ics` links. Falls back to `VERCEL_PROJECT_PRODUCTION_URL` |
| `RALLY_TZ` | no | Default `America/Los_Angeles` |
| `RALLY_PROACTIVE_DAILY_CAP` | no | Unprompted messages per chat per day. Default 6 |
| `RALLY_HARD_DAILY_CAP` | no | All messages per chat per day (loop breaker). Default 40 |
| `RALLY_NUDGE_AFTER_MIN` | no | Minutes before nudging a non-voter, and between nudges. Default 60 |
| `CRON_SECRET` | yes for cron | Bearer token for `/api/cron`. Vercel Cron sends it automatically |
| `RALLY_STORE` | no | `memory`, `file` or `upstash`. Default: `upstash` if `KV_REST_API_*` is set, otherwise a JSON file |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | prod | Upstash Redis / Vercel KV REST credentials (also accepts `UPSTASH_REDIS_REST_URL` / `_TOKEN`) |

## Configure the Linq webhook

In dashboard.linqapp.com → Developer Tools → Webhooks → **Create Webhook**:

- **URL:** `https://<your-domain>/api/linq/webhook?version=2026-02-03`
- **Version:** `2026-02-03`
- **Events:** `message.received`, `poll.vote.added`, `poll.vote.removed` (add `participant.added` later)
- **Phone lines:** your Rally line
- Copy the signing secret into `LINQ_WEBHOOK_SECRET`.

The create form has no secret field: `signing_secret` comes back **only once**, in the create response (`WebhookSubscriptionCreatedResponse`), so copy it right away. The API version:

```bash
curl -s https://api.linqapp.com/api/partner/v3/webhook-subscriptions \
  -H "Authorization: Bearer $LINQ_API_KEY" -H 'Content-Type: application/json' \
  -d '{"target_url":"https://<your-domain>/api/linq/webhook?version=2026-02-03",
       "subscribed_events":["message.received","poll.vote.added","poll.vote.removed"],
       "phone_numbers":["+14156052249"]}'
# → {..., "signing_secret": "whsec_..."}
```

Register the final URL, with no redirects: Linq turns 301/302 into a GET and drops the event.

## How it works

```
iMessage ──▶ Linq ──webhook──▶ /api/linq/webhook
                                │ 1. verify Standard Webhooks signature (whsec_, ±300 s)
                                │ 2. 200 OK immediately; work continues in next/server `after()`
                                ▼
                         lib/agent.ts  handleInbound()
                                │ dedupe event_id (at-least-once delivery)
                                │ count real sender once → Merry Shipmas /api/v1/public/users
                                │ record redacted turn → /api/turns mirror
                                ▼
                         lib/policy.ts  gate()   ← cheap rules, no LLM
                                │  START / mute / unmute / numbered vote → handled directly
                                │  1:1 or mention → ask the brain
                                │  group + plan signal (time + activity/RSVP) → ask the brain
                                │  otherwise → silent (no tokens spent)
                                ▼
                         lib/brain.ts  runBrain()  → Nebius Token Factory (JSON out)
                                │ {should_speak, confidence, reason, action, reply, topic, options, lock_option, lang}
                                ▼
                         lib/policy.ts  finalize()
                                │ addressed → always reply
                                │ proactive → only propose_options, confidence ≥ 0.75,
                                │             once per topic per day, under the daily cap, not muted
                                ▼
                         lib/plan.ts  state machine
       idle → collecting (native poll, or numbered replies on SMS/RCS) → nudging → locked (.ics) → reminded
                                ▼
                         lib/linq.ts  send / typing / polls / chat info
```

**When Rally speaks**

| Situation | Behavior |
| --- | --- |
| 1:1 chat | Always replies. `START` gets an instant welcome (no model call, no link) |
| Group, `@Rally` / "Rally …" / a Linq mention of the line | Always replies |
| Group, not addressed | Silent unless the model is ≥ 0.75 confident a plan is forming and no plan is running. At most once per topic per day; at most `RALLY_PROACTIVE_DAILY_CAP` per day |
| "Rally 安静" / "Rally quiet" / "shh Rally" | Mutes unprompted messages (one short ack). Mentions still work. "Rally 回来" / "Rally back" unmutes |
| A vote reply ("2", "1,3", "选2") while collecting | Recorded silently. Rally only speaks when the vote locks the plan |
| Any chat over `RALLY_HARD_DAILY_CAP` | Silent, even when addressed (loop breaker) |

**Plan rules:** a plan locks when one option has a strict majority of the expected voters, or when everyone has voted (ties go to the earlier option). The model can also lock or cancel when someone asks ("Rally, lock Friday"). Nudges go out one person at a time, every `RALLY_NUDGE_AFTER_MIN`, as a Linq @mention, which notifies the person even if they muted the chat. Reminders go out in the 3 hours before the start time.

**Linq constraints we respect:** no links in the first outbound message of a chat (`say()` moves the link into a follow-up message); a poll can't be the first message of a chat and has no question field, so Rally sends one line of text, then the poll; polls work on iMessage only, so SMS/RCS groups get numbered replies; typing indicators work in groups too.

**Latency:** the webhook acknowledges in about 80 ms. The brain uses a 9 s hard timeout and falls back to a fixed bilingual reply, so a reply always lands under 15 s. With `DeepSeek-V4.1-Flash-1017-fast`, a brain call measured 0.7–2.3 s end to end (about 180–290 tok/s) on 2026-12-13.

**Privacy:**
- `/api/turns` shows only `u_<24 hex>` person ids (HMAC-SHA256 with `HASH_SECRET`) and `c_<hex>` chat ids. Before display, text is stripped of phone numbers, emails, links, street addresses, @handles and known names.
- Raw handles stay on the server: they are needed to @mention people and to match votes.
- Chat history kept for the model's context expires after 24 h.

**State:** the `KV` interface lives in `lib/store/types.ts`, with three adapters: `MemoryKV`, `FileKV` (JSON file; the default for `next dev`) and `UpstashKV` (REST). On Vercel, each serverless instance has its own memory and `/tmp`, so **use Upstash/Vercel KV in production**.

**Cron:** `vercel.json` runs `/api/cron` once a day, the most Vercel's Hobby plan allows. Every inbound message also ticks its chat's plan. For hourly nudges, point an external pinger (such as cron-job.org) at `/api/cron` with `Authorization: Bearer $CRON_SECRET`, or use Vercel Pro.

## Telemetry (Merry Shipmas)

For each **real inbound message** (`message.received` from someone other than Rally, plus poll votes), Rally sends this, once per sender (deduplicated in KV, retried if the POST fails):

```http
POST https://app.merryshipmas.com/api/v1/public/users
X-MS-Ingest-Key: $MS_INGEST_KEY
{"project_id": "$MS_PROJECT_ID", "channel": "linq", "hashed_person_id": "u_<24 hex>"}
```

`hashed_person_id` is computed exactly as the shipmas-starter README specifies: `"u_" + HMAC_SHA256(MS_INGEST_KEY, "${MS_PROJECT_ID}:linq:${sender}").hex().slice(0, 24)`. The public page also loads `<script src="https://app.merryshipmas.com/u.js" data-project="$MS_PROJECT_SLUG">`. That script checks the request's Origin against the live URL saved in Merry Shipmas, so test it on the deployed URL in an incognito window.

## Built with Nebius

Rally's hottest loop runs on open weights through **Nebius Token Factory**:

- `lib/nebius/client.ts` calls `https://api.tokenfactory.nebius.com/v1/chat/completions` (OpenAI-compatible) with `NEBIUS_MODEL_ID`, `response_format: json_object` and a hard timeout. It is adapted from `nerdconf/shipmas-starter/nebius-open/ts`.
- Every judged decision (should Rally speak, what are the options, which date is "this Saturday", which language) is one structured call to the model in `lib/brain.ts`.
- Each real completion returns `{model, latencyMs, tokensPerSec}`. Rally stores the latest one, and `<NebiusModelBadge />` renders it live on `/` (in the mirror header and in the brain playground). `POST /api/brain` returns the same telemetry in JSON.
- Model choice: checked against the live catalog (`GET /v1/models`) on 2026-12-13.

  | Model | Brain call | Notes |
  | --- | --- | --- |
  | `deepseek-ai/DeepSeek-V4.1-Flash-1017-fast` | 0.7–2.3 s, ~200–290 tok/s | Correct dates; no invented venues. **Chosen** |
  | `Qwen/Qwen3-30B-A3B-Instruct-2507` | 3.5–6.4 s, ~40 tok/s | |
  | `google/gemma-3-27b-it` | 1.6–6 s, ~30–45 tok/s | |

Try it:

```bash
curl -s https://<your-domain>/api/brain -H 'content-type: application/json' \
  -d '{"text":"@Rally dinner this Friday? 4 of us","history":["anyone around this week?"],"is_group":true}'
```

## Layout

```
app/
  page.tsx                  companion page (sms: CTA, how-to, live mirror, brain playground)
  layout.tsx                /u.js tag
  api/health                GET 200 JSON
  api/linq/webhook          signed webhook, ack fast, process in after()
  api/brain                 POST {text, history?, is_group?} → brain JSON + decision + telemetry
  api/turns                 last 5 redacted turns + badge + median latency
  api/ics/[planId]          calendar file for a locked plan
  api/cron                  nudges + reminders
components/                 LiveMirror, BrainPlayground, NebiusModelBadge
lib/
  agent.ts                  orchestration (webhook → policy → brain → plan → Linq)
  brain.ts                  prompt, JSON parsing, deterministic fallback
  policy.ts                 when-to-speak gate + finalize
  plan.ts                   plan state machine (pure)
  linq.ts                   Linq API client
  signature.ts              Standard Webhooks verification
  hash.ts / redact.ts       ids and PII scrubbing
  telemetry.ts              Merry Shipmas user counter
  state.ts / store/         chat + plan persistence over the KV interface
  nebius/                   Token Factory client + badge helper
tests/                      vitest
```
