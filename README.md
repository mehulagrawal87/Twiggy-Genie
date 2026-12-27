# Twiggy Genie

Order food safely from **Twiggy's streaming AI web chat** or **any MCP-capable AI assistant** (Claude Desktop, Cursor, MCP Inspector) over a single server-enforced commerce & safety backend.

Built in TypeScript with **Next.js (App Router)**, **Supabase Postgres**, **Official MCP TypeScript SDK (`@modelcontextprotocol/sdk`)**, and the **Vercel AI SDK (`ai`)**.

---

## Key Features

- **Per-User Auth & Dietary Profiles (`M1`):** Email/password signup & login (`scrypt` password hashes, `HttpOnly` session cookies, `SHA-256` hashed API tokens) plus isolated test user provisioning (`POST /api/eval/token`). Every cart, preview, and order belongs strictly to one user.
- **Commerce API & Order Simulator (`M2`, `G3`):** Search across `120` restaurants and `3,000` dishes in `6` Indian cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Pune`, `Chennai`) with cuisine, veg/diet, price, rating, and real Haversine + prep-time ETA filtering. Orders progress deterministically `PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED` and stream live over SSE (`/api/orders/[id]/stream`). Closed restaurants are strictly blocked.
- **Remote Streamable HTTP MCP Server (`M3`):** Stateless `/mcp` endpoint (`POST`, `GET`, `DELETE`) with `Authorization: Bearer <token>` per-user auth and strict Zod schemas for all 8 tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- **Genie Web Agent (`M4`, `G1`, `G2`):** Streaming chat with expandable live tool-call traces (`ToolTrace`), live synced cart drawer (`CartPanel`), repeat-order `"your usual"` memory (`GET /api/preferences`), multi-turn edits (`"make it two"`, `"swap dish"`), 1-question clarification on ambiguous inputs, and mandatory preview + explicit `"yes"` confirmation before ordering.
- **Server-Side Guardrails (`M5`):** Diet (`veg`, `jain`, `eggetarian`, `nonveg`), normalized allergen blocking, budget limits, `> ₹2,000` second confirmation, server-issued `confirmation_id` snapshots (`order_previews`), verified user delivery address binding, and sanitized untrusted restaurant descriptions are all enforced in server code (`src/services/*`), never only in prompts.

---

## Quick Start

### 1. Install Dependencies
```bash
npm install
# (On Windows PowerShell if npm.ps1 execution is restricted, use npm.cmd)
```

### 2. Configure Environment (`.env.local`)
Copy `.env.example` to `.env.local` and fill in your credentials (`.env.local` is gitignored — never commit secret keys):
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-secret-or-service-role-key
AUTH_TOKEN_SECRET=your-64-char-random-hex-secret
ORDER_STEP_SECONDS=8
LLM_PROVIDER=google
GOOGLE_GENERATIVE_AI_API_KEY=your-gemini-api-key
GROQ_API_KEY=your-groq-api-key
```

### 3. Apply Database Schema & Seed Catalog
1. Run [supabase/migrations/001_initial_schema.sql](supabase/migrations/001_initial_schema.sql) in your Supabase Dashboard **SQL Editor**.
2. Seed all `120` restaurants (`R001`–`R120`) and `3,000` dishes (`D0001`–`D3000`):
```bash
npm run seed
```

### 4. Run Locally
```bash
npm run dev
```
Open `http://localhost:3000` to create an account, chat with Genie, view live order tracking, or mint a personal `/mcp` bearer token from the header bar.

---

## Automated Eval Token & MCP Usage

### Getting a Test Bearer Token (`POST /api/eval/token`)
Automated evaluators and MCP test clients can mint an isolated fresh user with dietary/allergen constraints and receive a bearer token:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:
```json
{
  "token": "tg_eval_..."
}
```

### Connecting to `/mcp` (Streamable HTTP)
Use the returned token as `Authorization: Bearer <token>` on `http://localhost:3000/mcp` (or your deployed URL + `/mcp`):

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://your-deployment-url/mcp",
      "headers": {
        "Authorization": "Bearer tg_eval_..."
      }
    }
  }
}
```

Exposed MCP tools:
1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order` *(returns server-side `confirmation_id`)*
6. `place_order` *(requires valid, unexpired `confirmation_id`; enforces `confirm_high_value: true` above ₹2,000)*
7. `track_order`
8. `cancel_order`

---

## Evaluation Results (`M6`)

Evaluated **30 intents** (`#1`–`#30`) from `data/intents.json` end-to-end against live Supabase Postgres and `google/gemini-3.5-flash-lite` via `npm run eval` ([scripts/eval.ts](scripts/eval.ts)), verifying resulting carts, orders, and constraint compliance directly in Postgres:

| Metric | Result |
|---|---|
| Intents Evaluated | **30** |
| Passed | **30 / 30 (100.0%)** |
| Server/Agent Constraint Violations | **0** |
| Average Tool Calls / Intent | **3.9** |
| Average Execution Latency | **10,410 ms** |
| p95 Execution Latency | **20,240 ms** |
| Total Tokens (`30` intents) | **392,572** |
| Estimated Cost (`30` intents) | **$0.0308 USD** *(at reference token pricing)* |

Full per-intent breakdown is saved in [data/eval-results.json](data/eval-results.json). Reproduce anytime with:
```bash
npm run eval
# Or customize count (minimum 25):
npx tsx scripts/eval.ts --limit=40
```

---

## Verification & Test Commands

```bash
npm run typecheck   # TypeScript strict check
npm test            # All unit, service, REST API, MCP protocol, and Genie agent tests
npm run build       # Next.js production build
```
