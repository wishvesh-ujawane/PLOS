> **Partly superseded (6 Dec 2026, ADL #40/#43/#45).** Agents now commit and push only to `stage` (the testing environment with its own Supabase database); the owner opens pull requests from `stage` into `main`. **`main` replaces `production-main` as Vercel's production branch** (switch steps: `docs/RUNBOOK.md` §2.1); after the switch `production-main` is frozen and the branch contract below no longer applies. Docker, NextAuth and `db push` instructions here are obsolete; follow the root documents (`ARCHITECTURE.md`, `AGENTS.md`). **v2 production go-live and every production deploy: `docs/RUNBOOK.md` §5–§6** (10 Dec 2026).

# PLOS — Deployment & Commit Playbook

> **Authoritative source of truth** for how code moves from your laptop → GitHub → Vercel → `plos.cloud101.in`.
> Anchored to **ADL #37** (Vercel production branch = `production-main`).
>
> Last updated: 2026-06-22 (Phase 2 close-out — after `main` was fast-forwarded to `production-main`).

---

## 1. Branch contract

| Branch | Role | Who pushes | What happens on push |
|---|---|---|---|
| `production-main` | **Live prod** — single source of truth | You | Vercel auto-deploys to `plos.cloud101.in` |
| `main` | Mirror / GitHub default | Fast-forward only from `production-main` | Nothing on prod (preview deploy at `*.vercel.app` only — ignorable) |
| `feat/*` (optional) | Risky or multi-day work | You | Vercel builds a preview URL; no prod impact |

**Hard rule:** never commit directly to `main`. Always `production-main` → fast-forward `main`.

---

## 2. Daily commit loop (the 90% case)

```powershell
# 1. Sanity check before you start
git status
git pull origin production-main          # always start clean

# 2. Work, then stage in logical chunks
git add <files for one concern>
git commit -m "type(scope): subject (Phase X - ADL #N)" `
           -m "- bullet 1" -m "- bullet 2"

# 3. Push when the commit is self-contained AND builds
cd plos-app
npm run build                            # local guard — catches Vercel build fails
cd ..
git push origin production-main          # triggers prod deploy
```

### Commit message convention

- First line: `type(scope): subject` — e.g. `fix(ai):`, `feat(auth):`, `docs(runbook):`, `chore(deploy):`.
- Reference the **ADL #** when relevant.
- Use repeated `-m` flags for bullet body — readable in `git log --oneline` *and* full log.

Example (real, from history):

```
fix(ai): clean up production chat error UX (Phase 2 - AI module - ADL #34)

- humanize provider errors: raw HTTP JSON bodies no longer leak into the chat UI...
- gate Ollama out of the Vercel chain: ollamaProvider.available() now returns false...
```

---

## 3. Deploy gates — run BEFORE `git push origin production-main`

Every push to `production-main` is a prod deploy. Treat these as a mental checklist:

| Gate | Command | Why |
|---|---|---|
| Lint clean | `npm run lint` | Vercel build fails on ESLint errors (hit 3× in Phase 2 — ADL #34/#35) |
| Build clean | `npm run build` | Catches `force-dynamic`, type errors, missing env-var usage |
| Migration sanity | If `prisma/schema.prisma` changed → see §5 | Hosted Neon vs local divergence |
| Env-var sanity | If new `process.env.X` → add to Vercel **before** push | Build will pass, runtime will 500 |
| E2E smoke (big changes) | `npm run test:e2e -- m00 m12` | Auth + chat are the highest-blast-radius modules |

---

## 4. Weekly `main` sync (history hygiene)

Once a week, or after a notable batch (like the 18-commit Phase 2 stack):

```powershell
git checkout main
git pull origin main
git merge --ff-only production-main
git push origin main
git checkout production-main
```

Always fast-forward. Never merge commits. Never reverse direction.

---

## 5. Schema changes (the dangerous path)

Follow **[plos-app/docs/MIGRATION-RUNBOOK.md](../plos-app/docs/MIGRATION-RUNBOOK.md)** literally. Short version:

```powershell
# Local first
cd plos-app
npx prisma migrate dev --name <descriptive_name>   # writes migration + applies locally
# verify app still works locally

# Hosted Neon
./scripts/db/migrate-hosted.ps1                    # applies same migration to Neon
# verify prod still works (Vercel will redeploy after the next code push)

# Then commit
git add prisma/ src/
git commit -m "feat(db): <change> (ADL #N)"
git push origin production-main
```

**Never** push a schema change to `production-main` before running `migrate-hosted.ps1` — Vercel will deploy code that expects columns Neon doesn't have.

---

## 6. When to use a feature branch

Default = commit straight to `production-main`. Branch only when **any** of these is true:

- Change spans >1 day and you need to push intermediate state without deploying.
- Risky refactor (auth, AI provider chain, migrations on >1 table).
- You want a Vercel preview deploy to test before going live.

```powershell
git checkout -b feat/<short-name> production-main
# ... commits, push to remote ...
git push -u origin feat/<short-name>     # Vercel builds a preview URL

# When ready to release:
git checkout production-main
git pull origin production-main
git merge --ff-only feat/<short-name>    # or --no-ff if you want a merge-commit marker
git push origin production-main

# Clean up
git branch -d feat/<short-name>
git push origin --delete feat/<short-name>
```

---

## 7. Two-PC discipline (office ↔ home)

The #1 way to corrupt the workflow is forgetting to `pull` on the other PC.

### Start of every session (either PC)

```powershell
cd C:\PLOS
git fetch --all --prune
git checkout production-main
git pull origin production-main
git status                               # must say "up to date" and "clean"
```

### End of every session

```powershell
git status                               # nothing uncommitted
git log origin/production-main..HEAD     # nothing unpushed
```

If both lists are empty, the other PC will pick up cleanly tomorrow.

---

## 8. Rollback playbook (know it cold BEFORE you need it)

If a push breaks prod:

### Option A — Vercel UI (fastest, no git)
1. Vercel → **Deployments** → pick the previous green build.
2. Click **Promote to Production**.
3. Fix the code at leisure, then push the fix normally.

### Option B — `git revert` (preserves history)
```powershell
git revert <bad-sha>                     # creates an inverse commit
git push origin production-main          # Vercel redeploys the good state
```

### Option C — hard reset (only if nobody else pulled the bad sha)
```powershell
git reset --hard <last-good-sha>
git push --force-with-lease origin production-main
```

**Order of preference:** A → B → C. Never C without `--force-with-lease`.

---

## 9. ADL discipline

Every push that:
- changes the deploy contract,
- adds a new env var,
- changes auth / AI / migration behavior,
- or codifies a "we agreed to do X going forward" decision

…gets an **ADL #** in the commit subject. That's how Future-You debugs prod at 11pm.

Active ADL stack (as of 2026-06-22):
- **#34** — AI provider chain (Gemini → OpenAI → Anthropic; Ollama gated off Vercel).
- **#35** — Hosted Neon + Vercel runbook; admin-reset script.
- **#36** — `RESET_SECRET` gates password reset in prod.
- **#37** — Vercel production branch pinned to `production-main`; `main` is mirror-only.

---

## 10. TL;DR card — pin this somewhere

```
WORK     → commit to production-main
PUSH     → only after lint + build pass locally  → deploys to prod
SYNC     → fast-forward main from production-main weekly
SCHEMA   → migrate local → migrate-hosted → push code, in that order
TWO PCs  → pull at start, verify "up to date + clean" at end
BREAK    → Vercel "Promote to Production" of last green build
```

---

## Related docs

- [plos-app/docs/MIGRATION-RUNBOOK.md](../plos-app/docs/MIGRATION-RUNBOOK.md) — hosted Neon + Vercel env-var runbook.
- [plos-app/.env.production.hosted.example](../plos-app/.env.production.hosted.example) — canonical hosted env-var template.
- [AGENT-ARCHITECT.md](AGENT-ARCHITECT.md) — agent system overview.
- `.github/agents/Agent GIT.agent.md` — git-operation agent contract.
