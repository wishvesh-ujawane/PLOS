# PLOS — Personal Life OS

PLOS is a personal second-brain and life command center: projects, habits,
goals, journal, daily planning, an AI coach, and a chat assistant — all
running against a **local** Postgres database (no remote DB ever).

Architecture, agents, and decisions live under `docs/` and `.github/agents/`:

- [`docs/AGENT-ARCHITECT.md`](../docs/AGENT-ARCHITECT.md) — system design + Architecture
  Decisions Log (ADL #1 → #37).
- [`docs/DEPLOYMENT.md`](../docs/DEPLOYMENT.md) — branch contract, deploy gates, rollback playbook.
- [`plos-app/docs/MIGRATION-RUNBOOK.md`](docs/MIGRATION-RUNBOOK.md) — hosted Neon + Vercel env-var runbook.
- Each specialist sub-agent (Frontend, Backend, AI, LocalDB, Audit, Git,
  Builder, Test E2E, Test Module) is created just-in-time in
  `.github/agents/`.

---

## Quick start (home PC only — see "Execution Environment" in the orchestrator)

```bash
# 1. install deps
npm install

# 2. no Ollama needed: AI uses the scripted "fake" provider locally
#    (AI_PROVIDER, see .env.example); hosted environments use Portkey

# 3. run migrations + seed
npm run db:dev:migrate
npm run db:dev:seed

# 4. dev server
npm run dev
```

Open <http://localhost:3000>.

---

## Mobile / LAN access (use PLOS from your phone)

Goal: open PLOS on your phone over WiFi and install it to the home screen as
a proper app (ADL #27 — PWA shell).

### One-time setup (home PC)

1. **Bind the dev server to all interfaces** (PLOS ships a script for this):

   ```bash
   npm run dev:lan
   ```

   This is `next dev -H 0.0.0.0 -p 3000`, so the server listens on every
   network interface instead of just `127.0.0.1`.

2. **Find the home PC's LAN IP**:

   ```powershell
   ipconfig | Select-String "IPv4"
   ```

   Note the address on your WiFi adapter (e.g. `192.168.1.42`).

3. **Open Windows Firewall for port 3000** (run **elevated** PowerShell):

   ```powershell
   New-NetFirewallRule `
     -DisplayName "PLOS dev 3000" `
     -Direction Inbound `
     -LocalPort 3000 `
     -Protocol TCP `
     -Action Allow `
     -Profile Private
   ```

   `-Profile Private` restricts the rule to networks you've marked as
   "Private" (your home WiFi) — it will **not** open the port on public
   networks. Verify your WiFi is set to Private in
   Settings → Network & Internet → WiFi → Network profile type.

   To remove later:

   ```powershell
   Remove-NetFirewallRule -DisplayName "PLOS dev 3000"
   ```

### Each session

1. Home PC: `npm run dev:lan` (or `npm run start` for the production build).
2. Phone (same WiFi): open `http://YOUR_LAN_IP:3000` (e.g.
   `http://192.168.1.42:3000`).
3. Sign in with your usual PLOS credentials. The LAN address works because the
   CSRF check compares `Origin` with the request's own host (`src/lib/origin.ts`).
4. **Install to home screen** (one-time per device):
   - **iOS Safari** → Share → "Add to Home Screen".
   - **Android Chrome** → ⋮ → "Install app" (or "Add to Home Screen").

   PLOS launches full-screen with its own icon and the dark-theme status
   bar (manifest + apple-web-app meta — ADL #27).

### Caveats

- **HTTP, not HTTPS.** The LAN dev server is plain HTTP. Home-screen install
  works on iOS/Android over HTTP for `localhost` and explicit IP literals,
  but a small set of Web APIs (clipboard write, Web Push, service workers)
  are gated to HTTPS — none of which PLOS uses today. If you ever need them,
  set up `mkcert` locally or deploy to Vercel.
- **No offline.** PLOS is shell-only PWA (no service worker). If WiFi drops
  mid-session, requests will fail with a network error — that's expected
  (ADL #27).
- **DB stays on the home PC.** The phone talks to the home PC over WiFi;
  the home PC talks to Postgres on `localhost:5432`. Nothing leaves the LAN.

---

## Useful scripts

See `package.json` for the full list. The common ones:

| Script | Purpose |
|---|---|
| `npm run dev` | Dev server bound to `localhost:3000` |
| `npm run dev:lan` | Dev server bound to `0.0.0.0:3000` (phone access) |
| `npm run build` | Prisma generate + Next production build |
| `npm run start` | Production server (uses `.env.production.local`) |
| `npm run db:dev:migrate` | Create + apply a new dev migration |
| `npm run db:dev:seed` | Re-run the seed against `plos_dev` |
| `npm run db:dev:studio` | Prisma Studio against `plos_dev` |
| `npm run db:prod:migrate:deploy` | Apply migrations to `plos_prod` (Docker, :5433) |
| `npm run test:e2e` | Playwright suite against `plos_test` |

**E2E notes.** On an empty `plos_test`, run `npx dotenv -e .env.test -- prisma migrate deploy`
first: Playwright waits for the web server before its global setup, and `/login` reads the
`users` table. `.env.test` forces the fake AI provider and blanks every real-service key, so no
test sends email or calls a model. For results that match CI, run against a production build
(`CI=true`, after `npm run build` with `ENABLE_DESIGN_PAGE=1`); the dev server's overlay and
on-demand compiling cause false focus and navigation failures.
