# Deploy QueryPilot on Vercel

Deploy the whole repository as one project. Vercel serves the React build and routes requests under `/api` to the Express function. Neon stores the app's accounts, sessions, uploads, query history and pins. Visitors can use the sample dataset or their own CSV and Excel files. They never have to connect a database.

## 1. Put the project on GitHub

Extract the download. Open the folder containing `package.json`, `vercel.json`, `api`, `server` and `web` in VS Code.

**Existing repository** — Back up local changes. Merge the downloaded files into the repository root, including `api`, `server`, `web`, `test`, `vercel.json`, both package files and the ignore files. Keep your own `.git`, `.env` and `.querypilot` directory. Review the changes, commit them and push to your existing branch. Skip the new repository commands below.

**New repository** — Create an empty [GitHub repository](https://github.com/new) named QueryPilot. Leave the automatic README, license and gitignore options off. Run these commands from the extracted project folder in PowerShell. Replace YOUR_USERNAME with your GitHub username.

```powershell
git init
git add .
git status --short
```

Check that `.env`, `.querypilot/`, `.vercel/` and `node_modules/` are absent. The blank template `.env.example` is safe to include. Then run the following commands.

```powershell
git commit -m "Deploy QueryPilot with Vercel and Neon"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/QueryPilot.git
git push -u origin main
```

## 2. Copy your Neon connection string

1. Open the [Neon console](https://console.neon.tech/) and select your existing QueryPilot project. If you do not have one, create a project.
2. Click **Connect**, choose the database, branch and role and enable **Connection pooling**. Copy the full PostgreSQL URL with the SSL parameters. Use an app role that can create tables and enable the vector extension.
3. Keep the URL private. The app creates its tables, enables pgvector and adds the sample store on the first API request. No manual table import is needed.

Use the same Neon branch and database to keep existing accounts and saved results. Sign in with the same account on the new site. Register a guest workspace on the old site before switching domains if you want to keep it. Guest cookies belong to their original domain. A new Neon database starts fresh. Files and users in an embedded local database do not transfer automatically.

## 3. Import in Vercel

Open [New Project](https://vercel.com/new), connect GitHub and select **Import** next to the repository. If Vercel detects more than one project, select the directory containing `vercel.json`. For a normal checkout that is the repository root. Do not select just `web`, `server` or `api`.

| Setting | Value |
| --- | --- |
| Root Directory | `./` when the files are at the repository root |
| Framework Preset | Vite |
| Install Command | `npm ci --include=dev` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Node.js | 24.x |

The project files specify these build settings. Leave the dashboard overrides off when they match. There is no start command, separate backend URL or PORT variable to enter.

## 4. Add environment variables and deploy

Add each name and value separately under **Environment Variables** for **Production**. Paste raw values without quotes or a variable name in the value field. Use a separate Neon branch and keys for previews if you enable them.

| Name | Value |
| --- | --- |
| DATABASE_URL | Full pooled Neon URL from step 2 |
| NODEJS_HELPERS | `0` so Express handles requests and responses |
| AI_PROVIDER | `groq` for Groq summaries or `local` for calculated insights only |
| GROQ_API_KEY | Your private [Groq API key](https://console.groq.com/keys) when using Groq |
| GROQ_MODEL | `openai/gpt-oss-120b` when using Groq. This is also the project default. |

The app automatically uses secure session cookies for standard Vercel production and preview deployments. Leave Vercel's system environment variables enabled. You can also set `COOKIE_SECURE=true` explicitly. Never prefix secrets with `VITE_` or commit them to Git.

**Public demo** — With Groq enabled, guests can use your AI quota by default. Questions, schema information, prior examples and up to 25 result rows may reach the provider. Use permitted data. For a demo without paid calls use `AI_PROVIDER=local`. To keep AI for your own account only, follow **Optional paid AI controls** in the README before sharing the site. The in-memory rate limits are per function instance.

Click **Deploy** and open the production domain. If you edit variables later, use **Deployments → Redeploy** to apply those changes.

## 5. Check the result

1. Visit the live domain with `/health` added to the end. The first request initializes the database. Expect `{"ok":true}`.
2. Open the app and choose **Settings**. Storage should read **PostgreSQL**. Query engine should read **groq** if enabled for this account.
3. Try **Revenue by region**. Confirm the chart and calculated insight. For Groq, also check for **AI interpretation**. Save the result and refresh the same domain to confirm that it stays in history.

| Problem | Fix |
| --- | --- |
| API responds with HTML or 404 | Verify the root folder, `api/handler.js` and `vercel.json` were pushed together. Remove older catch-all rules that route the API to the frontend. |
| 503 from /health | Check the production DATABASE_URL, role, branch and SSL settings. If extension permissions are missing, enable vector in the dedicated app database with an authorized role. Check Vercel runtime logs and redeploy after changing variables. |
| AI summary unavailable | Confirm the key and model under Production. Redeploy, open the saved result and click **Retry summary**. For a 429, check quota and wait before retrying. |
| 413 on import | Vercel's default request limit is 4.5 MB. A small spreadsheet can expand into a larger JSON request. Split it into smaller files or reduce columns. |
| New empty workspace | Use the production domain, sign into your registered account and check that the database and branch are the same. |

Further reading includes [Vercel's Git deployment guide](https://vercel.com/docs/getting-started-with-vercel), [environment variables](https://vercel.com/docs/environment-variables), [Express request handling](https://vercel.com/docs/functions/runtimes/node-js/advanced-node-configuration), [function limits](https://vercel.com/docs/functions/limitations) and [Neon connection settings](https://neon.com/docs/connect/connect-from-any-app).
