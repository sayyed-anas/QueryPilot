# QueryPilot AI

**Deploy on Vercel** — Follow the [step-by-step deployment guide](VERCEL.md). Use one Vercel project for the frontend and API. Vercel requires a server-side Neon connection for persistent data.

**Start locally without a configuration file.** Users can query Northstar Store or import their own CSV or Excel files. In production, the operator can set `DATABASE_URL` once on the server to store the application data in Neon.

Ask a question about a dataset, inspect the generated PostgreSQL query, check the result against a chart or table, and export a report. QueryPilot includes a fictional retailer with 16,149 orders and a second dataset to practice file imports.

**Stack** · React 19, Vite, Tailwind CSS 4, Radix UI, Lucide, Recharts, Node.js, Express 5, PostgreSQL, pgvector, Zod, and optional Groq or Gemini inference.

## Update the previous QueryPilot-Neon download

1. Stop the server and back up your project. If you made your own source edits, merge the changes instead of overwriting them.
2. For an unchanged copy, merge this download into your current project, including the new `api` folder, `vercel.json`, ignore files, package files, `server`, `web/src` and `test`. Keep your original `.env` and `.querypilot` directory. Dependencies and database tables are unchanged.
3. For Groq, if your existing `.env` still uses `llama-3.3-70b-versatile` and you are on the free or developer plan, replace that line with `GROQ_MODEL=openai/gpt-oss-120b`. Keep your existing `GROQ_API_KEY`. On a hosted service, edit the same environment variable on the server. Changing `.env.example` alone has no effect.
4. Run `npm run dev` in your existing folder. For a hosted installation, rebuild and redeploy. Refresh the app and open the same dataset and query. Click **Retry summary** under the warning. Old history entries keep their original warnings until you retry.
5. If your earlier dashboard had fewer than three views, open **Data sources**, select the file and choose **Dashboard → Generate dashboard** or **Complete dashboard**. Dates remain optional.

## Run on Windows

1. Install Node.js 24 with npm. Extract the ZIP completely.
2. Open the folder containing this README in VS Code. Double-click **Start-QueryPilot.cmd** in File Explorer, or open a PowerShell terminal in the folder and run the commands below.
3. Open [http://localhost:5173](http://localhost:5173). Keep the terminal open. Stop with Ctrl+C.

```powershell
npm ci
npm run dev
```

The first launch creates the database and seeds the sample store. Allow a few seconds. If PowerShell blocks npm.ps1, run `npm.cmd ci` and `npm.cmd run dev`. Linux and macOS use the same npm commands.

The default installation needs internet for package installation. Once installed it runs without an API key, cloud account or separate PostgreSQL server. Local mode uses rules for common questions. To enable the language model, follow **Enable AI** below.

## Try it in five minutes

1. Select **Last 7 days** on the overview. Inspect revenue and average order value against the previous seven days. Return to 30 days.
2. Ask **Top 5 products by revenue in the last 6 months**. On the included dataset, Studio Headphones should lead with $192,284.47. Open **SQL** to see the 180-day window and five-row limit. Use **Table** to verify the values.
3. Ask **Now by region** in the follow-up box. Confirm that the grouping changed and the metric and date range stayed the same. Click **Save**, **Pin** and **Export**.
4. Ask **Compare revenue by channel vs the previous 30 days**. The two periods use the same length. A change in revenue alone cannot establish why it occurred.
5. Choose **Import data** and open `examples/subscriptions.csv`. Inspect the inferred schema. Click **Dashboard**, then **Generate dashboard**. The server builds views from the actual column types. If a suggestion cannot run, the dashboard can try another one. Use **Complete dashboard** to fill missing slots without repeating pinned questions.

   Dates are optional. For example, a file containing Month and Sales with month names such as January will show totals, row counts and averages by month. Numeric-only data can use summary cards. Monthly trends require a real date column. Use YYYY-MM-DD when possible. New imports also accept year-first dates with slashes and day-first or month-first dates when the whole column has an unambiguous order. Ambiguous and mixed columns remain text. Existing uploads keep their stored column types and work without re-importing. To enable a trend on an old text date column, import a copy with ISO dates.
6. Ask **Total revenue by city where plan = Team**. Try **Monthly revenue by signup_date**. Export the chart, results, and SQL as a PDF. Use CSV for full-precision data.
7. Open **Settings** and create an account to retain guest work across devices. Open a private browser window to check that another guest sees only the demo store.

Guest sessions last 30 days. Expired sessions and inactive guest workspaces older than 31 days are cleaned up on server startup. Account sign-in replaces the current guest session. The portfolio version does not provide email verification, password recovery, or MFA. Keep a record of your credentials.

## Enable AI

Open the existing `.env` in the project root. For a fresh installation, create it once with PowerShell.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

For Groq, set these values in the file. Replace the placeholder with your own key.

```dotenv
AI_PROVIDER=groq
GROQ_API_KEY=your_key_here
GROQ_MODEL=openai/gpt-oss-120b
```

For Gemini, set `AI_PROVIDER=gemini`, `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-3.5-flash-lite`. The model IDs in the template are configurable examples. Use a model available to your account that supports JSON responses. Restart the server and verify the engine in **Settings**. If AI planning fails, a supported query can fall back to local rules. The result shows which engine actually ran.

- Built-in upload suggestions and dashboard views use server-defined plans that pass through the usual validator and SQL compiler. When a model is enabled, it can still summarize the computed results.
- For free-form questions, the planner gets the current schema, the question, the previous query plan for follow-ups and up to three examples from this user and source. Negative ratings exclude examples.
- The retrieval step uses 384-dimensional vectors and cosine distance in pgvector. The default encoder hashes normalized terms locally. For semantic search, set `EMBEDDING_MODE=gemini` and supply a Gemini key. This can be combined with Groq for chat. The Gemini encoder sends the question to Gemini. Separate namespaces keep incompatible vectors apart.
- A second model call interprets up to 25 aggregated result rows and suggests another question. QueryPilot also computes a deterministic finding from the returned rows. Check the data and SQL before relying on an interpretation.
- Settings adds up reported chat tokens for retained queries. Enter both prices per million in `.env` for a cost estimate. This excludes embeddings, deleted runs, and calls without a stored result. Check actual charges with the provider.
- Cloud features send data to the configured provider and may cost money. Use synthetic or authorized data. Set `AI_OWNER_ONLY=true` and provision an owner before making a paid key available on a public demo. Leave `AI_PROVIDER=local` for a guest-only demo.

Never put provider keys or connection strings in frontend code, variables beginning with VITE_, commits, or screenshots.

### How to recover a missing AI summary

A calculated insight comes directly from the query rows. It remains visible even if the separate AI request fails. Your database settings can stay as they are.

- **Retry summary** sends the saved question, validated plan, calculated insight and up to 25 result rows to the same AI provider using its currently configured model. It keeps the original query, chart, bookmark and pin. It does not rerun the SQL. **Run again** creates a fresh query result instead.
- The app retries a temporary server failure or an incomplete summary once automatically. Authentication, model access and rate-limit errors stop immediately. Requests may use paid tokens. A provider error displays a short explanation and an HTTP status when available. Raw error bodies are discarded.
- **401 or invalid key** — Check the key on the server. **403 or model unavailable** — Check your account's access and the exact model ID. **429** — Wait for the indicated interval or check your provider quota. **Timeout or 5xx** — Try again later.
- After changing a server setting, restart the app. **Settings** shows the configured provider. To verify it works, run a query and look for **AI interpretation** below the calculated insight. Local mode works without an API key and produces calculated insights only.

Model references are available in the [Groq migration list](https://console.groq.com/docs/deprecations) and [Gemini migration list](https://ai.google.dev/gemini-api/docs/deprecations).

## Use Neon PostgreSQL for persistent workspaces

1. Create a dedicated Neon database for QueryPilot. Copy its PostgreSQL connection string, including its SSL options, to `DATABASE_URL` in the root `.env`.
2. The database role needs permission to create the application tables, indexes and the vector extension. The server applies `server/schema.sql` at startup. If your role lacks extension privileges, ask the database administrator to enable pgvector first.
3. Restart the server. **Settings → Storage** should show **PostgreSQL**. Create your account here. A newly configured database starts a separate workspace. The app does not copy existing embedded data.
4. For hosting, use the same app database URL in your server environment. Without it, local state lives under `.querypilot/` and will disappear if the hosting platform replaces that disk. Only one server process should use an embedded database directory at a time.

The application database stores accounts, guest sessions, uploaded data, saved results and vectors. The dataset picker only shows the built-in store and the current user's uploads. No one needs to enter database credentials in the app.

**Upgrading an existing installation.** To retain QueryPilot accounts, uploads and saved file queries, keep your existing application `DATABASE_URL`. Only file-based and sample queries are accessible in this edition. A fresh database starts empty apart from the sample store. SQLite workspaces require a separate migration. Keep backups private.

**Optional paid AI controls.** To reserve cloud AI for one person, set `OWNER_EMAIL` to an unused email address and `AI_OWNER_ONLY=true`. Run `npm run owner` from a private terminal against the same app database before opening registration. Save the generated password and use Settings to sign in. All other users can still run local queries. Skip this step if you don't need this restriction.

## What a query can express

| Capability | Behavior |
| --- | --- |
| Numeric metrics | SUM, AVG, MIN, MAX |
| Counting | COUNT(*) or a count of distinct values |
| Breakdowns | One grouping column, optionally bucketed by day, week, month or year |
| Comparisons | Two consecutive periods of equal length, with optional grouping |
| Filtering | Up to five AND conditions in AI mode. In local mode, add one explicit condition at the end, such as `where city = Pune` |
| Limits | One dataset per question and up to 100 result rows. Large groups and time series can be truncated. |
| Time | Trailing windows end on the newest date in the dataset. Local months use 30 days, years use 365. Calendar buckets can include partial periods. |
| File import | Trusted CSV or first worksheet of XLSX, 4 MB input, up to 5,000 rows, 40 columns and 15 uploads per workspace. The server accepts up to 6 MB of JSON. On Vercel the default request limit is 4.5 MB. |
| Export | Query PDF includes a preview chart, results, SQL and parameters. Overview CSV contains daily metrics. PDF uses a basic Latin font. Use CSV for other scripts. |

Local parsing supports a limited English vocabulary. Use exact field names, one metric and one grouping. Review the plan tags because unsupported wording can be ignored. Overview date controls only affect overview metrics. Include a time period in free-form questions when needed. For uploads, use unique headers, ISO dates and plain numbers without currency symbols. Identifiers with leading zeroes are treated as text. Preview the inferred schema before analysis.

## Engineering guide

| File | Responsibility |
| --- | --- |
| `vercel.json`, `api/handler.js` | Vercel build, API rewrites and shared database initialization |
| `server/index.js`, `server/api.js` | Same-origin HTTP service, API routes, limits and error handling |
| `server/db.js`, `server/schema.sql` | PostgreSQL pools, embedded PGlite, pgvector, seeding and transactions |
| `server/auth.js` | Opaque session cookies, server-side token digests and salted scrypt password hashes |
| `server/sources.js` | Column inference and private file uploads |
| `server/local.js`, `server/ai.js` | Rule-based planning, retrieval, model adapters, one plan correction attempt and reporting |
| `server/query.js` | Zod plan validation, type checking, parameterized SQL compiler and read-only execution |
| `web/src/` | Dashboard, charts, query history, imports, settings and browser exports |
| `scripts/evaluate.js`, `test/` | Execution benchmark, API isolation and regression tests |

The server accepts a question and source ID. It constructs a typed plan, validates the aggregate and identifiers against the selected schema, and binds values separately. It never executes SQL strings supplied by the browser or model. The PostgreSQL connection uses an eight-second statement timeout in transactions. The embedded engine is intended for local development.

## Test and evaluate

```powershell
npm test
npm run eval
npm run build
npm start
```

Tests use a disposable embedded PostgreSQL database. Provider tests use mock HTTP responses. The local evaluation compares 12 questions against independently written SQL using the same synthetic data. It compares grouped values to three decimal places and ignores row order. This is a small regression suite, so a full pass does not predict accuracy on arbitrary queries.

For a live provider benchmark, configure a key and run `npm run eval -- --ai`. This sends synthetic questions and results to the configured model and can incur charges. A fallback to local mode counts as a failed AI case. No provider credentials are needed for the default checks.

## Other deployment options for Node.js

- Use Node 24. Install with `npm ci`, build with `npm run build`, start with `npm start`. The Express service serves the compiled React frontend and API on the same port. Health check path is `/health`.
- On a Node host such as Render, use `npm ci --include=dev && npm run build` for the build command and `npm start` for the start command. Set the Neon app database URL as the server environment variable `DATABASE_URL`. For HTTPS set `COOKIE_SECURE=true`. Leave PORT to the host.
- If your hosting setup has a trusted reverse proxy, configure `TRUST_PROXY_HOPS` for the exact number of trusted hops. Otherwise leave it at zero. The in-memory rate limiter is per process.
- A Dockerfile is included. Build with `docker build -t querypilot .` and run with `docker run --rm --env-file .env -p 5173:5173 querypilot`. Use Neon or a dedicated persistent volume for state. For local HTTP, keep secure cookies disabled.
- Before using this portfolio app with production data, review access policies, account recovery, retention, backup, abuse prevention and provider terms. Cloud deployment and API subscriptions are separate from this source package.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| The site will not open | Open the localhost link printed in the terminal. If the port is busy, set PORT=5174 in .env and restart. |
| The app says Local rules | Verify AI_PROVIDER, the matching key and model name. Restart after changes. Missing keys leave the app in local mode. |
| A guest sees an empty history | Choose the same dataset. A new browser or expired guest session opens a fresh workspace. Register before switching devices. |
| A hosted database appears to reset | Check DATABASE_URL on the deployed server and verify PostgreSQL in Settings. |
