# PLOS Runbook

Step-by-step instructions for running PLOS. Follow the steps in order. Each step ends with a **Check** so you know it worked.

| Section | What it covers | Status |
|---|---|---|
| 1. Your PC and testing | What you can run on the office PC | Ready |
| 2. Stage website and production branch | One-time setup of the test website | Ready (do this now) |
| 3. Scheduler | Running jobs every 15 minutes on production | Ready (production at go-live; stage optional) |
| 4. Backups | Taking and restoring backups | Ready (stage now; production at go-live) |
| 5. Moving to the new domain | Go-live on `life.wishveshujawane.in` | Written in Phase 14 |
| 6. Changing secrets | Replacing passwords and keys | Not written yet |
| 8. Android app | Signing key, updates, Firebase, installing on your phone, phone journeys in GitHub | Ready (8.2, 8.3 and 8.5 for the first app build; 8.4 before notifications; 8.9 optional) |
| 9. Before you start using the Android app | One-time setup and the checks on the phone after the app is pushed | Ready (do this once the stage website is back) |
| 10. Moving to a new Vercel account | Moving production and stage to a new Vercel Hobby account | Done 21 Dec 2026 (websites 20 Dec, phone app 21 Dec) |

**Words used in this guide**

| Word | Meaning |
|---|---|
| **Production** | The real website you use every day: `life.wishveshujawane.in` |
| **Stage** | A private copy of the website for testing new work. It has its own database, so testing never touches your real data |
| **Branch** | A line of code in GitHub. `main` feeds production; `stage` feeds the stage website |
| **Environment variable** | A setting (like a password or address) stored in Vercel, not in the code |
| **Secret** | Any password, key or connection string. Keep secrets only in your password manager, Vercel and GitHub. Never paste them into a file, chat or email |

---

## 1. Your PC and testing

### 1.1 What runs where
| Task | Office PC | GitHub (automatic, on every push) |
|---|---|---|
| Code checks, unit tests, build | Yes | Yes |
| Database tests | No | Yes |
| Full browser tests | No | Yes |
| Updating the stage or production database | No | Yes |

**Rules:**
- Don't install Docker or a database on the office PC.
- Never put a stage or production database address in a file on the PC, not even "just to test".

### 1.2 Setting up the PC
1. Install Node.js 24 LTS.
2. Get the code with your personal GitHub account:
   - The remote address must be `https://wishvesh-ujawane@github.com/wishvesh-ujawane/PLOS.git`.
   - Set your name and email **for this repo only**:
     `git config --local user.name "Wishvesh Ujawane"`
     `git config --local user.email "wishvesh.ujawane@gmail.com"`
   - Don't change the global git settings.
3. Work on the `stage` branch.
4. Open a terminal in `plos-app` and run `npm ci`.
5. Because of the office proxy, run `$env:NODE_USE_ENV_PROXY = "1"` first in any terminal where Node needs the internet.

### 1.3 Reading test results
- Every push to `stage` runs all checks on GitHub (**Actions** tab).
- A red (failed) check means: don't merge `stage` into `main` until it's fixed.

---

## 2. Stage website and production branch
You do these steps yourself in the Vercel, Supabase and GitHub websites. The coding agent never changes them.

**The end result:**

| | Branch | Website | Database |
|---|---|---|---|
| **Production** | `main` | `plos.cloud101.in` | Stays as it is until go-live |
| **Stage** | `stage` | Your stage address (step 2.4) | New Supabase project `plos-stage` |
| Any other branch | any | Temporary preview links | None |

**Order:** 2.0 → 2.1 → 2.2 → 2.3 → 2.4 → 2.5. Section 2.6 is only for when you want to run jobs by hand.

### 2.0 First: find out what production uses
The old database is a **cloud** Supabase project, not only a local Docker one. The project ID is `vgvlbjyongfpuevdytew` and it's in the Sydney region.

1. **Find the old project.** Open `https://supabase.com/dashboard/project/vgvlbjyongfpuevdytew`. Try each account you may have used (Gmail, GitHub, office email).
2. **See what production points to.** In Vercel, open the project → **Settings → Environment Variables**. Look at the **Production** value of `DATABASE_URL`, but only the part after `@`.
   - Contains `vgvlbjyongfpuevdytew` → production uses the old Supabase project.
   - Contains `neon.tech` → production uses a Neon database instead.
3. **Open `plos.cloud101.in` and sign in.**
   - **Works:** good. Leave production alone.
   - **Doesn't work** and the project is **paused**: press **Restore** in Supabase. Paused free projects can only be restored for a limited time.
   - **Doesn't work** and the project is **gone**: production v1 is retired. Nothing is lost for v2: it starts with a fresh database, and your real data comes back in through imports during onboarding. Tell the agent, so this guide and the plan can be updated.

> **Free plan limit:** Supabase allows 2 active free projects. The old project plus `plos-stage` uses both. Production v2 gets its own project at go-live (Phase 14). An unused free project pauses after about a week; just restore it when you need it.

**Check:** you know which database production uses and whether it works.

### 2.1 Make `main` the production branch
Right now Vercel publishes production from `production-main`. We switch it to `main` **without changing what's live**. `main` must first catch up with `production-main`; otherwise production would go back to older code.

1. In Vercel, open **Deployments** and filter by **Production**. Note the commit ID of the live deployment.
2. In a terminal in `C:\PLOS`, run:
   `git fetch`
   `git log -1 origin/production-main`
   The commit ID must match the one from step 1. If it doesn't, stop and ask the agent.
3. Move `main` up to the same commit:
   `git push origin origin/production-main:main`
   If git refuses, stop and ask. Never use "force".
4. In Vercel, open **Settings → Environments → Production → Branch Tracking** and set it to `main`. On the older screen this is **Settings → Git → Production Branch**.
5. Vercel redeploys production from `main`. It's the same code as before.
6. From now on, don't use `production-main` any more. New work reaches production only through a pull request from `stage` into `main`.

**Check:** `plos.cloud101.in` opens and works exactly as before.

### 2.2 Create the stage database (Supabase)
1. In Supabase, click **New project**:
   - **Name:** `plos-stage`
   - **Region:** Mumbai (`ap-south-1`)
   - **Database password:** let Supabase generate a strong one. Save it in your password manager.
2. Switch off Supabase's automatic API, because the app doesn't use it and it could expose tables. Go to **Project Settings → Data API** and either remove `public` from the exposed schemas or turn the Data API off.
3. Click **Connect** at the top of the project. Copy two addresses into your password manager, with your database password filled in where it says `[YOUR-PASSWORD]`:
   - **Transaction pooler** (port `6543`): add `?pgbouncer=true&connection_limit=1` to the end. This is your **`DATABASE_URL`**.
   - **Session pooler** (port `5432`, address starts with `aws-0-ap-south-1.pooler.supabase.com`). This is your **`DIRECT_URL`**.

**Check:** both addresses are saved in your password manager and nowhere else.

### 2.3 Let GitHub create the tables
GitHub builds the database tables for you on every push to `stage`. It only needs the database address.

1. In GitHub, open the PLOS repo → **Settings → Secrets and variables → Actions → New repository secret**.
   - **Name:** `DIRECT_URL_STAGING`
   - **Value:** the **Session pooler** address from step 2.2.
2. Open the **Actions** tab, then the latest run on `stage`, and click **Re-run all jobs**.
3. Wait for the job **Migrate stage database** to turn green. Before the secret existed, this job only printed "not configured".

**Only if the stage database already had tables from an earlier try:** clear it first. In Supabase (make sure the header says `plos-stage`), open **SQL Editor** and run:
`DROP SCHEMA public CASCADE; CREATE SCHEMA public; GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role; GRANT ALL ON SCHEMA public TO postgres;`
This deletes everything in stage, which only ever holds test data. Then repeat step 2.

**Never** run `prisma db push`, `prisma migrate reset` or `scripts/db/migrate-hosted.ps1` against stage or production.

**Check:** in Supabase `plos-stage`, open **Table Editor**:
- the `_prisma_migrations` table lists every migration;
- no table shows an "RLS disabled" warning.

### 2.4 Set up the stage website (Vercel)
**A. Choose the stage address**
- **Simple:** Vercel's own branch address, `https://<project>-git-stage-<team>.vercel.app`. You can find it on any `stage` deployment, and it never changes.
- **Nicer (recommended):**
  1. In Vercel, open **Settings → Domains** and add `stage.wishveshujawane.in`.
  2. Set **Git Branch** to `stage`.
  3. Add the CNAME record Vercel shows at your domain provider.

**B. Add the settings.** Open **Settings → Environment Variables**. For each row, select **Preview**, choose **"Select a custom Preview branch"** and enter `stage`.

| Name | Value |
|---|---|
| `DATABASE_URL` | Transaction pooler address (step 2.2) |
| `DIRECT_URL` | Session pooler address (step 2.2) |
| `APP_URL` | Your stage address from A, starting with `https://`, no `/` at the end |
| `NEXT_PUBLIC_APP_URL` | Same as `APP_URL` |
| `APP_SECRET` | A new random value, **at least 32 characters**. Use your password manager's generator (letters and numbers). Needed for access tokens |
| `CRON_SECRET` | Another new random value, **at least 16 characters**. Needed to run jobs (step 2.6) |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET` | For vision pictures and attached photos and PDFs. See step 2.7. Without them, the app works but uploads show an error. You can add these later |
| `RESEND_API_KEY`, `EMAIL_FROM` | From Resend. Without them, "forgot password" emails aren't sent. You can add these later |

**Rules for secrets:**
- Never reuse a production value on stage.
- Never reuse the same random value for two settings.

**C. Remove old settings** from the stage Preview variables. They are no longer used:
- `NEXTAUTH_URL`
- `NEXTAUTH_SECRET`
- `AUTH_TRUST_HOST`
- `RESET_SECRET`

**D. Check the general Preview settings** (the ones for **all** preview branches). They must **not** contain a production database address or any production secret. Delete any that do.

**E. Turn off Vercel's login wall for stage.** In **Settings → Deployment Protection**, switch **Vercel Authentication** off (owner decision, 9 Dec 2026). PLOS has its own sign-in, and the Master Planner's sync (§2.8) can't get past Vercel's login. Keep your stage password strong.

**F. Redeploy.** Push any commit to `stage`, or go to **Deployments**, open the latest `stage` deployment and click **Redeploy**.

### 2.5 Check that it all works
1. Open your stage address. Because the database is new, you'll see **Create account**: you are the only user.
2. Create your test account and add a test task.
3. In Supabase `plos-stage`, open **Table Editor**: the user and the task are there.
4. Open `plos.cloud101.in`: the test task is **not** there, and production looks the same as before.
5. In GitHub **Actions**, the last run on `stage` is green.

**If something fails**, tell the agent which step and what you saw. Never paste passwords or connection strings into the chat.

### 2.6 Run the scheduled jobs by hand (stage only)
Stage has no automatic scheduler. To run the jobs (daily clean-up, nudge checks), call the "tick" address yourself.

1. Only if Vercel Authentication is still on (see 2.4 E): in Vercel, open **Settings → Deployment Protection** and create a **Protection Bypass for Automation** secret (this lets a script past the login wall). Otherwise skip it and leave out the `x-vercel-protection-bypass` header below.
2. In PowerShell, set both secrets for this window only:
   `$env:STAGE_CRON_SECRET = "<your stage CRON_SECRET>"`
   `$env:STAGE_BYPASS = "<your bypass secret>"`
3. Run:
   ```powershell
   $h = @{ Authorization = "Bearer $env:STAGE_CRON_SECRET"; "x-vercel-protection-bypass" = $env:STAGE_BYPASS }
   Invoke-RestMethod -Method Post -Uri "https://<your-stage-address>/api/cron/tick" -Headers $h
   ```
4. The reply should be `accepted: true`. The jobs run just after the reply.

**Check:** in Supabase `plos-stage`, the `job_runs` table has new rows:
- `tick:…`
- `upkeep:<date>`
- `nudges:<user>:<date>T<hour>`

**Good to know:**
- Running it again within the same hour or day does nothing new. Each job runs once per period.
- If a job failed, the next call retries it, 3 times at most.

### 2.7 Turn on uploads (stage)
Vision board pictures and photos or PDFs attached to Inbox and Library items are kept in a private Supabase Storage bucket. You only need this if you want them; everything else works without it.

1. In Supabase `plos-stage`, open **Storage → New bucket**.
2. Name it `plos-private`. Leave **Public bucket** off. If you restrict the file size or the file types (also on a bucket you already made: **Edit bucket**), allow **10 MB** and `image/jpeg`, `image/png`, `image/webp`, `application/pdf`. Click **Create**.
3. Open **Project Settings → API** (or **API Keys**) and copy:
   - the **Project URL** (`https://<ref>.supabase.co`),
   - the **service_role** secret key. Treat it like a password: it can read everything.
4. In Vercel (stage Preview variables, as in step 2.4 B) add:
   - `SUPABASE_URL` = the Project URL
   - `SUPABASE_SERVICE_ROLE_KEY` = the service_role key
   - `STORAGE_BUCKET` = `plos-private`
5. Redeploy `stage`.

**Check:** on the dashboard, add a vision with a picture. It shows on the board, and the file appears in `plos-private/<your user id>/vision/`.

**Good to know:**
- The bucket stays private. The app gives the browser short-lived links (1 hour to view, 60 seconds to upload).
- Pictures (JPEG, PNG, WebP) up to 5 MB and PDFs up to 10 MB are accepted. The app checks the file itself, not just its name.
- Attached files are limited to 500 MB in total. Check your Supabase plan's storage limit; stage and production each have their own.
- Deleting a vision deletes its picture; deleting a file, an item or a Library item deletes its files. Uploads that were never saved are removed by the daily job.

### 2.8 Connect the Master Planner (stage)
The planner sends your plan to PLOS when you press **Sync to PLOS**. You set it up once.

1. Merge the planner's pull request from branch `feat/sync-to-plos` (repo `master-financial-planner`), so `https://finance.wishveshujawane.in` has the **Sync to PLOS** panel.
2. In PLOS (stage), open **Settings → Connections → New token** (tokens made here can only import planner data):
   - Name: `Master Planner`
   - Allowed site: `https://finance.wishveshujawane.in` (exactly, no path)
   Click **Create token**.
3. Copy the token. PLOS shows it **once**.
4. In the planner, open **Privacy & backup → Sync to PLOS**. Paste:
   - PLOS address: your stage address, e.g. `https://plosapp-stage.vercel.app`
   - Access token: the token from step 3
   Then click **Connect**.
5. Make sure the planner isn't showing its sample data (PLOS refuses sample data), then click **Sync to PLOS**.

**Check:** the planner says "Synced. Snapshot saved." PLOS → Finance shows your net worth, and Finance → Imports lists a "Planner sync".

**Good to know:**
- Syncing again with no changes says "Already up to date." Nothing is added.
- "Reconnect PLOS: the token is invalid or revoked" means the token was revoked or mistyped. Make a new one (step 2) and paste it again.
- "Couldn't reach PLOS" means the request never got an answer from PLOS. Check that:
  - Vercel Authentication is off for stage (2.4 E);
  - the planner's address bar shows exactly `https://finance.wishveshujawane.in`, and the token's allowed site is the same;
  - the PLOS address in the planner is right.
- No planner sync yet? Finance → **Import** also takes the planner's JSON backup file.
- For spending, export the CSV in Finance Clarity and use Finance → **Import**. Map each category once; PLOS remembers the mapping.
- When the domain changes at go-live, only the PLOS address in the planner changes. The token stays.

### 2.9 Turn on reminders: push and email (stage)
Reminders (morning brief, medicines, key dates…) go by push to your phone or browser, and by email when push can't reach a device. Without these settings, nothing is sent from stage.

**A. Email (Resend)**
1. In Resend, create an API key with **Sending access** only. Add and verify your domain, or use Resend's test sender for now.
2. In Vercel (stage Preview variables, as in step 2.4 B) add:
   - `RESEND_API_KEY` = the key
   - `EMAIL_FROM` = e.g. `PLOS <reminders@yourdomain>` (a verified sender)

**B. Push (VAPID keys)**
1. On your PC, in `C:\PLOS\plos-app`, run:
   `npx web-push generate-vapid-keys`
   It prints a public key and a private key (made on your PC; nothing is sent anywhere).
2. In Vercel (stage Preview variables) add:
   - `VAPID_PUBLIC_KEY` = the public key
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY` = the same public key
   - `VAPID_PRIVATE_KEY` = the private key (secret)
   - `VAPID_SUBJECT` = `mailto:` followed by your email address
3. Redeploy `stage`.

**C. Your devices**
1. On your phone (install PLOS to the home screen first) and on your desktop browser, open **Settings → Notifications → Set up this device → Allow**.
2. Under **Devices**, press **Send test**. Also press **Send a test email**.
3. Reminders are sent when the jobs run: by hand on stage (2.6), or by the scheduler (3).

**Check:** the test notification appears on each device, the test email arrives, and each device shows **Active**.

**Good to know:**
- Notification text never contains amounts, health values or names; it links into PLOS.
- "Blocked" means the browser stopped accepting pushes (e.g. notifications were turned off). Allow them again and choose **Set up this device**.
- Changing the VAPID keys means every device has to be set up again.

### 2.10 Turn on AI (stage)
Without these settings, stage works with rule-based suggestions, and the website and the phone app show "AI is paused". **Settings → System** then says "AI isn't set up".

1. In Portkey, create an API key for stage. Don't reuse production's key, so you can turn off one without the other.
2. In Vercel (stage Preview variables, as in step 2.4 B) add:
   - `AI_PROVIDER` = `portkey`
   - `PORTKEY_API_KEY` = the stage key
   - `PORTKEY_BASE_URL` = the Portkey gateway address (the same as production's)
   - `AI_MODEL` = the model's name in Portkey's model catalog
   - `PORTKEY_CONFIG_ID` only if production uses a Portkey config
3. Redeploy `stage`.

**Check:** **Settings → System** shows AI as "Working". After the next Board refresh, "AI is paused" is gone; send one chat message to check.

**Good to know:**
- "The last AI call failed" means the settings are there, but the key or the model is wrong. Open **Settings → System → AI model**.
- All four of `AI_PROVIDER`, `PORTKEY_API_KEY`, `PORTKEY_BASE_URL` and `AI_MODEL` are needed. With any one missing, AI stays off.

---

## 3. Scheduler (every 15 minutes)
The scheduler calls PLOS's tick address every 15 minutes. Each call runs whatever is due (morning brief, reminders, clean-up). A missed call is caught up by the next one, and a job never runs twice for the same period. It isn't more often because every call is a Vercel function run, and the Hobby plan's monthly CPU allowance is small (ARCHITECTURE §16.4).

**Already set up with the old 5-minute schedule?** In **SQL Editor** run `select cron.alter_job((select jobid from cron.job where jobname = 'plos-tick'), schedule := '*/15 * * * *');` and check with `select jobname, schedule from cron.job;`.

Do this for **production at go-live** (Phase 14). For stage it's optional: running the tick by hand (2.6) is enough for testing.

1. In the Supabase project, open **Database → Extensions** and turn on **pg_cron** and **pg_net**.
2. Open **Integrations → Vault** (or **Project Settings → Vault**) and add two secrets:
   - name `plos_tick_url`, value `https://<site address>/api/cron/tick`
   - name `plos_cron_secret`, value: the site's `CRON_SECRET` (the same value as in Vercel)
   Use the Vault page, not the SQL editor, so the secret isn't saved in a query.
3. Open **SQL Editor** and run (no secrets in it; it reads them from the Vault):
   ```sql
   select cron.schedule(
     'plos-tick',
     '*/15 * * * *',
     $$
     select net.http_post(
       url := (select decrypted_secret from vault.decrypted_secrets where name = 'plos_tick_url'),
       headers := jsonb_build_object(
         'Authorization',
         'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'plos_cron_secret'),
         'Content-Type', 'application/json'
       ),
       body := '{}'::jsonb,
       timeout_milliseconds := 10000
     );
     $$
   );
   ```
4. Wait 30 minutes.

**Check:**
- `select status, start_time from cron.job_run_details order by start_time desc limit 5;` shows `succeeded` every 15 minutes.
- The `job_runs` table has a new `tick:…` row every 15 minutes.
- Test the alarm once: run `select cron.unschedule('plos-tick');`, wait 35 minutes, and open the Board. It shows "Scheduled jobs aren't running". Then run step 3 again; the message goes away after the next tick.

**Good to know:**
- Changing `CRON_SECRET` means updating it in Vercel **and** in the Vault (`plos_cron_secret`).
- If the site is behind Vercel Authentication (stage), the call is refused; keep stage on manual ticks (2.6).
- To stop the scheduler: `select cron.unschedule('plos-tick');`

---

## 4. Backups
A backup is a copy of the database and the pictures, locked with your own key. Only you can open it. You start it by hand in GitHub, once a week. When the last one is more than 7 days old, PLOS adds a task **"Take a PLOS backup"** and ticks it once the backup is recorded. **Settings → System** shows the last backup.

### 4.1 One-time setup
1. **Your backup key (age).** On a computer where you're allowed to install it, install `age` (https://age-encryption.org), then run `age-keygen -o plos-backup-key.txt`.
   - The file holds your **private key**. Keep it offline (password manager or a USB stick). Never put it in GitHub, Vercel or the repo. **If you lose it, your backups can't be opened.**
   - The line starting with `age1…` (also printed on screen) is the **public key**.
2. In GitHub → the PLOS repo → **Settings → Secrets and variables → Actions**, add these **secrets**:
   - `BACKUP_AGE_RECIPIENT` = the public key (`age1…`)
   - Stage: `DIRECT_URL_STAGING` (already there), `CRON_SECRET_STAGING` (the stage `CRON_SECRET`), and for pictures `SUPABASE_URL_STAGING` and `SUPABASE_SERVICE_ROLE_KEY_STAGING`
   - Only if stage has Vercel Authentication on: `VERCEL_BYPASS_STAGING` (step 2.6)
   - Production (at go-live): `DIRECT_URL_PROD`, `CRON_SECRET_PROD`, `SUPABASE_URL_PROD`, `SUPABASE_SERVICE_ROLE_KEY_PROD`
3. Under **Variables**, add `STAGE_APP_URL` (e.g. `https://plosapp-stage.vercel.app`) and, at go-live, `PROD_APP_URL`. Add `STORAGE_BUCKET` only if your bucket isn't called `plos-private`.

### 4.2 Take a backup
1. GitHub → **Actions → Backup → Run workflow**. Choose `stage` or `production`. Leave the Postgres version at `17` unless Supabase shows a different major version (**Project Settings → Infrastructure**).
2. When it finishes, open the run and download the artifact `plos-backup-<target>-<date>.tar.gz.age`. It's kept for 7 days only.
3. Store it offline, next to (but not in the same place as) your key.

- If `DIRECT_URL_PROD` is stored in the `production` environment (5.2), a production backup waits for your approval like a migration does.
- "… is not set for production. Nothing was backed up" means that secret is missing. Before 22 Dec 2026 the run silently backed up **stage** instead, so don't rely on older files named `plos-backup-production-…` until you've checked one.
- A warning about the Storage secrets means the pictures aren't in the file.
- **Deleted things stay in older backups.** PLOS removes what you delete from the app, its database and Storage, but not from backups already made. GitHub drops its copy after 7 days; a copy you downloaded keeps it until you delete that file. Restoring a backup (4.3) brings it back.

**Check:** Settings → System shows **Last backup: Today**.

### 4.3 Restore (and the restore drill)
Practise this once before go-live, and again after big schema changes. Use a **new, empty** Supabase project for the drill (e.g. `plos-restore-drill`), never the live one. You need a computer with `age` and the Postgres 17 client (`pg_restore`), for example a GitHub Codespace.

1. Unlock: `age -d -i plos-backup-key.txt -o backup.tar.gz plos-backup-<target>-<date>.tar.gz.age`
2. Unpack: `tar -xzf backup.tar.gz` → `database.dump` and a `storage/` folder.
3. In the new Supabase project, copy the **direct** connection string (port 5432).
4. Restore the database:
   `pg_restore --no-owner --no-privileges --dbname "<direct connection string>" database.dump`
5. Pictures and files (if any): in the new project create the private bucket `plos-private` and upload the `storage/` folder's contents, keeping the same folders (`<user id>/vision/…`, `<user id>/files/…`).
6. Point a test deployment at it (`DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) and sign in.

**Check:** you can sign in, the Board shows your data, and a vision picture loads. Write the date of the drill and anything that went wrong at the end of this section.

**Good to know:**
- The in-app **Settings → Data & account → Download my data** file is a second, simpler copy. It can be restored from the same page (it replaces everything at once).
- Delete the drill project afterwards.

**Restore drill log:** _not done yet_.

---

## 5. Production go-live (Phase 14)
You do these steps in the Supabase, Vercel, GitHub and DNS websites. The agent prepares the code; it never touches production. **Do 14.5 (the stage rehearsal) first**, and keep the old v1 database read-only until you retire it.

**What the code already does for production:**
- Functions run in Mumbai (`bom1`, `plos-app/vercel.json`), next to the database. Stage got this too: before, every query crossed from the US to Mumbai.
- The app refuses to start in production without `APP_URL` (https), `APP_SECRET` and `CRON_SECRET`, or with `AI_PROVIDER=fake` (`src/lib/env.ts`). Missing optional services (email, push, AI, storage) only turn their feature off; **Settings → System** shows which.
- CI job **Migrate production database** runs on every push to `main`, after all checks pass and after **you approve it**. It first refuses any database whose migration history isn't this repo's (such as the v1 database), then runs `prisma migrate deploy`.
- `npm run smoke -- <address>` checks a deployment without signing in (§6).

### 5.1 Production database (Supabase)
Same as stage (2.2), with these differences:
1. **Name** `plos-production`, **Region** Mumbai (`ap-south-1`). On the free plan you can have only 2 active projects; pause or delete one first if needed (never the v1 database before you retire it).
2. Turn off the Data API (2.2 step 2).
3. Save the **Transaction pooler** address with `?pgbouncer=true&connection_limit=1` (`DATABASE_URL`) and the **Session pooler** address (`DIRECT_URL`) in your password manager. Keep `sslmode=require` on both.

### 5.2 Let GitHub create the tables (with your approval)
1. GitHub → **Settings → Environments → New environment** → name `production`. Under **Deployment protection rules**, tick **Required reviewers** and add yourself. Optionally limit **Deployment branches** to `main`.
2. In that environment (or as a repository secret), add `DIRECT_URL_PROD` = the **Session pooler** address.
3. The next push to `main` (5.4) runs **Migrate production database**. It waits for you: open the run, click **Review deployments → Approve**.

**Check:** the job shows "Empty database: every migration will be applied", then `prisma migrate deploy` lists every migration, and in Supabase **Table Editor** no table shows "RLS disabled".

If the job says **"Refusing to migrate"**, `DIRECT_URL_PROD` points at the wrong database. Nothing was changed; fix the secret and re-run.

### 5.3 Production settings (Vercel)
1. **Settings → Environment Variables → Production only.** Add every variable in `plos-app/.env.production.hosted.example` with real values. Generate **new** `APP_SECRET` and `CRON_SECRET` (never stage's) and new VAPID keys if you want separate push keys.
2. Delete leftover v1 variables from Production: `NEXTAUTH_*`, `AUTH_TRUST_HOST`, `RESET_SECRET`, `DEFAULT_AI_PROVIDER`, `AI_FALLBACK_CHAIN`, `GEMINI_*`, `OPENAI_*`, `ANTHROPIC_*`.
3. Storage: create the private bucket `plos-private` in the production project (2.7 steps 1–3).
4. **Settings → Functions:** if a Function Region is set there, make it **Mumbai (bom1)** to match `vercel.json`.
5. **Settings → Git → Ignored Build Step:** remove the rule that skips production builds (B2). Do this only now, at go-live.

### 5.4 Release
1. Open a pull request from `stage` into `main`. Wait for every CI check to pass (lint, types, unit, integration, build, E2E).
2. Merge it. CI runs again on `main` and waits for your approval of **Migrate production database** (5.2). Approve it.
3. Vercel builds `main` and deploys it to production. If Vercel finishes before the migration, the site may show errors for a minute; approve the migration promptly.

### 5.5 First checks and the rest of go-live
1. Smoke check (§6). All checks must pass.
2. Open the site: you see **Create account** (empty database). Create your account, then do the real onboarding (Life-Board backup, profile, Finance Clarity CSV, planner sync with a **new** production token, 2.8).
3. Scheduler: section 3 in the production project, with the production address and `CRON_SECRET`.
4. Reminders: 2.9 with the production values; set up your devices again.
5. Backups: 4.1 production secrets and the `PROD_APP_URL` variable, then take the first backup (4.2).
6. **Settings → System:** every line is OK or explained.

### 5.6 Domain cutover (`life.wishveshujawane.in`)
**11 Dec 2026:** done; the owner disconnected `plos.cloud101.in` instead of redirecting it (step 3), so the old address no longer answers.
1. Vercel → **Settings → Domains → Add** `life.wishveshujawane.in`; add the DNS record Vercel shows. Wait for the certificate (HTTPS) to be issued.
2. Change `APP_URL` and `NEXT_PUBLIC_APP_URL` (Production) to `https://life.wishveshujawane.in` and redeploy (the public one is read at build time).
3. Make `plos.cloud101.in` redirect permanently (Vercel domain setting **Redirect to** `life.wishveshujawane.in`, 308).
4. Update the scheduler's `plos_tick_url` in the Supabase Vault, `PROD_APP_URL` in GitHub, and the PLOS address in the planner (its token keeps working).
5. On each device, open **Settings → Notifications** and set it up again (push is tied to the site address).

**Check:** `npm run smoke -- https://life.wishveshujawane.in` passes, the old address redirects, planner sync and a test push work.

### 5.7 Roll back
- **Code:** Vercel → **Deployments** → the previous production deployment → **Promote to Production**. Migrations are backward-compatible, so the previous build works with the newer database.
- **Data:** restore a backup into a new project (4.3) and point the production variables at it.

---

## 6. Every production deploy
1. Merge into `main` only through a pull request from `stage`, with all checks green.
2. Approve **Migrate production database** when the run asks (only if the pull request has a migration it does work; otherwise it reports that everything is up to date).
   - **Migrations that only add** (new tables or columns): approve straight away.
   - **Migrations that remove or rename** (a "contract" step, such as `202612112000_contract`): wait until Vercel shows the new deployment **Ready**, then approve. Until then the previous build is still serving and still reads the old columns.
3. After Vercel says **Ready**, run from `C:\PLOS\plos-app` (on the office PC, prefix with `$env:NODE_USE_ENV_PROXY="1";`):
   `npm run smoke -- https://<production address>`
   Every line must say PASS. It doesn't sign in or change anything.
4. Open the Board once and check that it loads with your data.

If something fails: roll back (5.7) and tell the agent which check failed. Never paste secrets into the chat.

---

## 7. Routine behaviour you might notice

### 7.1 Old chats are archived
Once a day (with the 3 AM clean-up), chats you haven't used for **120 days** are archived, except pinned ones. Archived chats are hidden from the list but kept.

- To see or bring one back: **Chat → Archived chats → Restore**. A restored chat gets a fresh 120 days.
- To keep a chat in the list for good, pin it.
- Nothing is deleted automatically; delete a chat yourself from its menu.

**Check:** in Supabase, `job_runs` has a `chat_archive:<date>` row each day; its `counts.archived` says how many were archived.

---

## 8. Android app
The Android app is built by GitHub, not on your PC. You install the first version by hand; after that the app offers its own updates. It talks to the **stage** website until you decide to make a production version.

### 8.1 What runs where
| Task | Office PC | GitHub (automatic) | Your phone |
|---|---|---|---|
| Code checks and unit tests for the app | Yes | Yes | — |
| Building and signing the APK (the install file) | No | Yes | — |
| Publishing a new version | No | Yes, as a GitHub release | — |
| Installing, updating, notifications, app lock, widget | — | — | Yes, you check these |

**Rules:**
- Don't install Android Studio or the Android SDK on the office PC.
- The signing key, its passwords and the Firebase file go only into your password manager and GitHub secrets. Never into the repo, a chat or an email.

### 8.2 Signing key and stage address (one time)
Android replaces an installed app only with a version signed by the **same key**. Lose the key and the app can't be updated any more, only removed and installed again (which erases what's saved on the phone, though not your data on the server).

**A. Make the key**
1. Choose a long password and save it in your password manager first.
2. On your PC, open PowerShell and run (one line):
   `& "C:\Program Files\Java\jdk-25\bin\keytool.exe" -genkeypair -v -storetype PKCS12 -keystore "$HOME\plos-release.keystore" -alias plos -keyalg RSA -keysize 2048 -validity 10000`
   - If that path doesn't exist, look for `keytool.exe` under `C:\Program Files\Java\`.
   - Enter the password when asked. For the name questions, your name is enough; the rest can stay empty. Answer `yes` to confirm.
3. Copy the file as text to the clipboard:
   `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\plos-release.keystore")) | Set-Clipboard`

**B. Give it to GitHub**
1. In GitHub open the repo → **Settings → Secrets and variables → Actions → Secrets → New repository secret**. Add:

| Name | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Paste the clipboard |
| `ANDROID_KEYSTORE_PASSWORD` | The password |
| `ANDROID_KEY_ALIAS` | `plos` |
| `ANDROID_KEY_PASSWORD` | The same password |

2. On the **Variables** tab add `MOBILE_API_URL_STAGE` = the address of your stage website (starting with `https://`, no `/` at the end).

**C. Keep a backup**
1. Save `plos-release.keystore` in your password manager or another safe place off this PC.
2. Delete the copy in your home folder and clear the clipboard (copy any other text).

**Check:** GitHub shows the four secrets and the variable. The next push that touches the app shows a green **Android app** run under **Actions**, with a **Signed APK and release** job, and a new release under **Releases**. Before the secrets exist that job is skipped and the run says "No APK was built". To build again without a commit (for example after fixing a secret), open **Actions → Android app → Run workflow**, branch `stage`. GitHub shows that button only once the app has been merged into `main`. Until then, ask the agent to push a small change to the app (or to `.github/workflows/mobile.yml`), which starts a new build.

### 8.3 Let the app find its updates (one time, renew when it expires)
The repo is private, so the app asks the PLOS website whether a newer version exists. The website needs a read-only GitHub token for that.

1. In GitHub open **your profile picture → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Name it `PLOS app updates`. Set the longest expiry offered. Under **Repository access** choose **Only select repositories** → `PLOS`.
3. Under **Permissions → Repository permissions** set **Contents** to **Read-only**. Leave everything else as it is.
4. Generate it and copy the token (it's shown once).
5. In Vercel (stage Preview variables, as in step 2.4 B) add `GITHUB_RELEASES_TOKEN` = the token. Redeploy `stage`.
6. Put a reminder in your calendar a week before the token expires.

**Check:** in the app, **Settings → This phone → About → Check for updates** says "You're up to date" or offers a version. "Couldn't check for updates" means the token is missing or has expired.

**Renewing:** repeat steps 1–5 with a new token, then delete the old one in GitHub. Until you do, the app keeps working; only the update check stops, and you can still download a version by hand (8.5).

### 8.4 Notifications from the server (Firebase, one time)
Most reminders are set on the phone itself and need none of this. Firebase is needed only for what the server sends: "Approvals waiting" and the test notification.

1. Go to the Firebase console, signed in with your **personal** Google account. **Add project** → name it → Google Analytics **off**.
2. **Add app → Android.** Package name: the stage app's id shown in `plos-mobile/app.config.ts` (`android.package`). Register it, then **download `google-services.json`**. Skip the remaining steps on that page.
3. Copy the file as text to the clipboard (adjust the path to where it was saved):
   `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\Downloads\google-services.json")) | Set-Clipboard`
   In GitHub add the secret `GOOGLE_SERVICES_JSON_BASE64` with the clipboard as its value. Then delete the downloaded file.
4. In Firebase: **Project settings → Service accounts → Generate new private key**. A `.json` file downloads. Open it in Notepad.
5. In Vercel (stage Preview variables) add, from that file:

| Name | Value from the file |
|---|---|
| `FCM_PROJECT_ID` | `project_id` |
| `FCM_CLIENT_EMAIL` | `client_email` |
| `FCM_PRIVATE_KEY` | `private_key`, the whole value between the quotes, including `-----BEGIN` and `-----END` |

6. Delete the downloaded `.json` file. Redeploy `stage`. Push any change to the app so GitHub builds a version that includes the Firebase file.

**Check:** in the app, turn on a notification type and allow notifications. **Settings → Notifications → Devices** shows "Android app" as **Active**, and **Send test** arrives on the phone.

### 8.5 Install the first version
1. On the phone, open the repo's **Releases** page in the browser, signed in to GitHub. Open the newest release whose tag starts with `android-stage-v` (its title is the version, like `0.1.12`).
2. Tap the `.apk` file to download it, then open it.
3. Android asks once to allow your browser to install apps. Allow it, go back, and tap **Install**.
4. Open PLOS and sign in with your PLOS email and password.

**Check:** the Board appears. Turn on flight mode, close the app and open it again: the Board still shows, with "You're offline".

### 8.6 Updating
A new build is made only when it's asked for: the pushed commit's message contains `[apk]`, or you run **Actions → Android app → Run workflow** on `stage`. Other pushes only check the app.

- The Board shows "Version … is available" when there's a newer build. Tap **Update**; Android asks you to confirm.
- The first time, Android asks to allow PLOS to install apps. Allow it and tap **Update** again.
- Your sign-in, saved data and waiting changes are kept.
- By hand instead: download the newer `.apk` as in 8.5 and open it. It installs over the current app.

**Check:** **Settings → This phone → About** shows the new version.

### 8.7 Lost or replaced phone
- **Lost:** on the website, sign out, then use **Forgot password?** on the sign-in page and set a new password from the email. A reset ends every other session, including the phone's. What's saved on the phone stays encrypted and can't sync any more. Then remove the phone in **Settings → Notifications → Devices**.
- **New phone:** install the app (8.5) and sign in. Everything comes from the server. Changes that were still waiting on the old phone are not transferred.

### 8.8 Good to know
- If you also keep the PLOS website installed on the phone (the PWA), reminders arrive twice. In **Settings → Notifications → Devices**, remove the browser entry for that phone.
- "Update required" means the app is too old for the website. Your saved data is still readable; update to sync again.
- The stage app and a future production app are separate apps with separate data.

### 8.9 Phone journeys in GitHub (optional, once stage is running)
GitHub can install each new build on an Android emulator and go through a few journeys with it: sign in and see the Board, capture something offline and watch it sync, open the Settings sections. They use the stage website, so they need it running and an account to sign in with. Until you add the account, this part is skipped and the run says "The phone journeys were skipped".

1. In GitHub: **Settings → Secrets and variables → Actions → Secrets**, add `MAESTRO_EMAIL` and `MAESTRO_PASSWORD`: the email and password you sign in to the **stage** website with (never production's).
2. Push any change to the app, or run **Actions → Android app → Run workflow** on `stage` (once that button exists, 8.2).

**Check:** the run shows a green **Phone journeys (Maestro)** job. The capture journey adds one made-up Inbox item and deletes it again. If the job fails while stage is paused, that's expected: remove the two secrets until it's back, or run it again later.

## 9. Before you start using the Android app
Everything in the app is built and its automatic checks pass. What's left can only be done by you, on GitHub, Vercel and your phone, once the stage website is running again. Work through it in order and tick each line. If a check fails, note what you saw (screen, message, time) and stop there.

### 9.1 One-time setup
- [ ] **Stage website is back.** Open the stage address in a browser: the PLOS sign-in page appears. "This deployment is paused" or a Vercel error page (402) means the free allowance is used up; wait for it to reset or change the plan in Vercel. While it's paused the app says "PLOS isn't answering right now" and keeps your changes waiting.
- [ ] **Code is on stage.** The latest commits are pushed to `stage` and **Actions** shows green runs for the website checks, the database migrations and **Android app** (with **Signed APK and release**).
- [ ] **Stage database is up to date.** The migration job of that run applied the app's two changes (`202612172330_session_kind`, `202612180130_push_kind`) and `202612221930_trust_fixes`; its log ends without errors.
- [ ] **Updates:** `GITHUB_RELEASES_TOKEN` is set on Vercel stage (8.3).
- [ ] **Notifications from the server** (optional; reminders on the phone work without it): Firebase set up and `GOOGLE_SERVICES_JSON_BASE64` added (8.4), then a new build made.
- [ ] **Phone journeys in GitHub** (optional): the stage test-account secrets added (8.9) and the **Phone journeys (Maestro)** job green.
- [ ] **Newest version on the phone.** Install the newest release by hand once (8.5): versions before the in-app update can't update themselves. From then on the app offers updates.

### 9.2 Checks on the phone
Use made-up test entries and delete them afterwards.

**Sign-in, sync and offline**
- [ ] Sign in. The Board, Today, Capture, Chat and More open.
- [ ] Flight mode on: capture something, tick a task, park an Inbox item, write in today's journal. Each shows at once, with the "waiting" chip in the app bar. Close and reopen the app: they're still there.
- [ ] Flight mode off: the chip clears within a minute, and the website shows the same changes.
- [ ] A conflict: with the phone offline, edit today's journal on the phone and on the website. Back online, **Settings → This phone → Sync → Sync issues** offers **Keep mine** and **Keep the server's**.
- [ ] Leave the phone for half an hour with a change waiting (app closed, online): **Sync** shows a later "Last synced" (the background task ran).

**Daily loop and life modules** (each screen loads; one change each works)
- [ ] Tasks: the views and filters, a new task offline, subtasks, done with Undo, delete.
- [ ] Board: set and tick the One Thing offline; snooze an item online; a link to a screen the app doesn't have opens the website.
- [ ] Journal and the evening check-in; Habits (tick today offline); Planning (tick a block offline; schedule a task online); Plan your day.
- [ ] Approvals (approve, edit, reject with Undo); Projects; Goals; Health (check-in and a dose offline); Finance (overview, a CSV import online); Relations; Businesses; Learning; a pillar page; Focus and visions.

**Reflect, AI and settings**
- [ ] Chat: a reply streams in; Stop works; an action chip's Undo works.
- [ ] Weekly review: start, the AI draft, finalise.
- [ ] Memory, About me (edit My notes), and every section in Settings opens. Offline, each shows what it showed last and its buttons say "Needs a connection".
- [ ] Setup: if the Board shows "Let's set up your board", **Set up** opens the five steps; **Skip setup** goes back to the Board.
- [ ] Don't test **Delete my account** on your real account.

**Notifications** (Settings → Notifications)
- [ ] With a type on for push, the notice asks to allow notifications, then Android's dialog appears. Allow.
- [ ] Set the morning brief two minutes ahead and save. Turn on flight mode: the reminder still arrives. Tapping it opens Plan your day.
- [ ] A medicine dose time inside quiet hours still reminds; a dose recorded before its time doesn't.
- [ ] With Firebase set up: **Devices** lists "Android app · {your phone}" as **Active**, and **Send test** arrives.
- [ ] Block notifications for PLOS in Android settings: the app shows "Notifications are blocked on this phone…", and the phone disappears from **Devices** after the next sync.

**App lock, sharing, widget**
- [ ] **Settings → This phone → App lock** on (asks for your fingerprint once). Close and reopen PLOS: it's locked; Unlock works. Away under 5 minutes: still open. Away 5 minutes or more: locked. The app switcher shows the lock screen.
- [ ] Share a web page from the browser to PLOS: Capture opens with the link; Save works, also offline.
- [ ] Share a Finance Clarity CSV from the Files app to PLOS: the import opens at its preview (online). Offline it says to share it again later.
- [ ] Add the **PLOS today** widget (long-press the home screen → Widgets). It shows the One Thing and the block now and next; tapping opens the Board. Sign out: it says "Open PLOS to sign in".

**Updates**
- [ ] Push any small change to `stage`. After the build, the Board shows "Version … is available". **Later** hides it; **Settings → This phone → About** still offers it. **Update** installs it and keeps your data.

### 9.3 Known differences from the website
These are done on the website; the app says so where it matters.
- Goals measured by a linked KPI, habit, health metric or planner goal are set up on the website.
- Health trends show as a table, not a chart.
- No bulk approve or reject on the phone.
- In the journal, italic, quotes and nested lists can't be edited on the phone (they show and are kept).
- New finance categories, business KPIs, vision pictures, the blocks of each day type, and data export and restore.
- Name, theme and password aren't changed in the app (the website has no screen for them either).
- A new access token is copied by selecting its text (there's no Copy button).
- Reminders can arrive a few minutes late: Android may delay them to save battery.
- The widget shows what was last synced, refreshed when you open the Board and about every 15 minutes in the background.

### 9.4 If something goes wrong
| You see | What it means | Do this |
|---|---|---|
| "PLOS isn't answering right now" | The stage website is paused or down | Check 9.1, first line. Changes keep waiting |
| "Update required" | The website needs a newer app | Update from the Board, or install by hand (8.5) |
| A change under **Sync issues** | The server refused it (deleted elsewhere, or not valid) | Fix and retry, or discard it |
| "Couldn't check for updates" | `GITHUB_RELEASES_TOKEN` is missing or expired | 8.3 |
| No reminders | Permission off, or push off for that type | Settings → Notifications |
| Signed out unexpectedly | The session ended (password reset, or expired) | Sign in again; waiting changes are kept |

---

## 10. Moving to a new Vercel account
This moves both websites to a new Vercel account on the free **Hobby** plan (ADL #57). You do every step in the Vercel, GitHub, Supabase and DNS websites; the agent never signs in to Vercel.

**What changes and what doesn't:**

| | Production | Stage |
|---|---|---|
| Address | Stays `life.wishveshujawane.in` | **Changes** to an address in the new account (step 10.2) |
| Database (Supabase) | Not touched | Not touched |
| Scheduler, backups, planner sync | Keep working, nothing to change | Two GitHub variables and the planner change (10.5) |
| Phone app | Not affected (it talks to stage) | Needs one new build, installed by hand (10.5) |
| Downtime | A few minutes while the address moves (10.6) | Until the new stage is set up |

**Order:** 10.1 → 10.2 → 10.3 → 10.4 → 10.5 (stage first, as the test) → 10.6 (production) → 10.7 → 10.8.

### 10.1 Before you start
1. Open your password manager and check that you have the **value** of every setting below. Vercel hides most values, so they can't be copied out of the old account.
2. In the **old** Vercel project, open **Settings → Environment Variables**. Write down the **name** of every variable and which environment it belongs to (**Production**, or **Preview** for branch `stage`). Never copy values into a file or a chat.
3. Use the list below as a checklist. Any variable that's in the old project but not here (for example `ENABLE_DESIGN_PAGE` on stage): copy it too.

| Setting | Production | Stage |
|---|---|---|
| `DATABASE_URL`, `DIRECT_URL` | Production database (5.1) | Stage database (2.2) |
| `APP_URL`, `NEXT_PUBLIC_APP_URL` | `https://life.wishveshujawane.in` | The **new** stage address (10.2) |
| `APP_SECRET`, `CRON_SECRET` | Same values as today | Same values as today |
| `AI_PROVIDER`, `AI_MODEL`, `PORTKEY_API_KEY`, `PORTKEY_BASE_URL`, `PORTKEY_CONFIG_ID` | If set today | If set today. The stage setup (2.4) never listed them; to turn AI on, see 2.10 |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET` | If set today | If set today (2.7) |
| `RESEND_API_KEY`, `EMAIL_FROM` | If set today | If set today (2.9) |
| `VAPID_PUBLIC_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Same values as today | Same values as today |
| `GITHUB_RELEASES_TOKEN` | If set today | If set today (8.3) |
| `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY` | If set today | If set today (8.4) |

**Why the same values:**
- **`APP_SECRET`** keeps the planner's access token working.
- **`CRON_SECRET`** keeps the scheduler working (it's also saved in the Supabase Vault and in GitHub).
- **The VAPID keys** keep your devices' notifications working.

If you've lost a value, see 10.8.

**Check:** you have every value, and the list of names, ready.

### 10.2 Create the account and the project
1. Sign up at vercel.com with a personal email and choose **Hobby**.
2. **Move the GitHub link to the new account.** On Hobby, Vercel builds a push only if the GitHub account that made the commit is linked to the Vercel account. Your commits come from `wishvesh-ujawane`, and a GitHub account can be linked to only one Vercel account.
   1. In the **old** account, open **Account Settings → Authentication**. Check that you can sign in there with email, so you're not locked out.
   2. Still in the old account, disconnect **GitHub** on that page.
   3. Sign in to the **new** account. Open **Account Settings → Authentication → GitHub → Connect** and sign in to GitHub as `wishvesh-ujawane`.

   From now on, the old project no longer builds new pushes. The live website keeps running as it is.
3. **Add New → Project → Import Git Repository.** If PLOS isn't in the list, click **Adjust GitHub App Permissions** and allow **Only select repositories → PLOS** for `wishvesh-ujawane`.
4. On the import screen:
   - **Project Name:** e.g. `plos`.
   - **Root Directory:** `plos-app`.
   - **Framework:** Next.js (Vercel finds it itself).
   - Leave **Environment Variables** empty here. Values entered on this screen would go to every environment, including stage.
5. Click **Deploy**. The first build may fail because settings are missing. That's expected; you redeploy in 10.5 and 10.6.
6. **Choose the new stage address.** In the new project, open **Settings → Domains → Add**. Enter a free name ending in `.vercel.app`, e.g. `plos-stage-<something>.vercel.app` (`plos-stage.vercel.app` still belongs to the old account). Set it to **Git Branch** `stage`. Save the full address (starting with `https://`) in your notes. (Chosen on 20 Dec 2026: `https://plosapp-stage.vercel.app`.)

**Check:** the project exists and the stage address shows under **Domains** with branch `stage`.

### 10.3 Add the settings
In the new project, open **Settings → Environment Variables**.
1. **Production:** add every Production variable from 10.1, with **only Production** ticked.
2. **Stage:** add every stage variable from 10.1, with **only Preview** ticked. Choose **"Select a custom Preview branch"** and enter `stage`. `APP_URL` and `NEXT_PUBLIC_APP_URL` are the new stage address from 10.2.
3. Tick **Sensitive** for every secret (passwords, keys, tokens, database addresses).
4. Add nothing to **Development** or to Preview for all branches.

**Rules for secrets (as in 2.4):**
- Never use a production value on stage, or a stage value on production.
- Never use the same random value for two settings.

**Check:** the Production list and the `stage` list match your notes from 10.1. The only difference from the old project is the stage address.

### 10.4 Project settings
In the new project, open **Settings**:
1. **Build and Deployment → Node.js Version:** `24.x`.
2. **Functions → Function Region:** Mumbai (`bom1`), or no override. `plos-app/vercel.json` already asks for `bom1`.
3. **Deployment Protection → Vercel Authentication:** off. PLOS has its own sign-in, and the Master Planner can't get past Vercel's login (2.4 E).
4. **Build and Deployment → Ignored Build Step:** leave it empty. Don't copy the old pre-go-live rule (B2) that skipped production builds.

**Check:** each of the four matches.

### 10.5 Stage first (it's the test)
**A. Build and check**
1. **Deployments** → the latest `stage` deployment → **Redeploy**. If there's none, push any commit to `stage`.
2. When it says **Ready**, run from `C:\PLOS\plos-app` (on the office PC, prefix with `$env:NODE_USE_ENV_PROXY="1";`):
   `npm run smoke -- https://<new stage address>`
   Every line must say PASS.
3. Open the new stage address and sign in with your stage account. Your stage data is there, because the database didn't move.

**B. Point everything at the new stage address**
1. GitHub → **Settings → Secrets and variables → Actions → Variables**:
   - change `STAGE_APP_URL` (backups, 4.1) to the new stage address;
   - change `MOBILE_API_URL_STAGE` (phone app, 8.2) to the new stage address.
2. Phone app: start a new build: **Actions → Android app → Run workflow**, branch `stage`, or, if that button isn't there yet (8.2), a pushed change to the app. When it's green, install the new release on the phone by hand (8.5). The installed app still asks the old address for updates, so it can't find this version itself.
   - The app installs over the current one and keeps your saved data and waiting changes.
   - If it asks you to sign in, sign in again.
3. Master Planner: only if you connected it to stage (2.8), change the PLOS address there to the new stage address. The token stays the same.
4. Stage notifications: on each device you use with stage, open **Settings → Notifications → Set up this device** again. Push is tied to the site address.

**Check:**
- the smoke check passes;
- stage shows your data;
- **Settings → System** is OK or explained;
- the phone app syncs;
- **Actions** shows a green run on `stage`.

### 10.6 Production (a few minutes of downtime)
1. In the new project, open **Deployments** and filter by **Production**. The latest deployment (from `main`) must be **Ready**. If the first build failed (10.2), open it and click **Redeploy**.
2. Run the smoke check on its own address (shown on the deployment, ending in `.vercel.app`):
   `npm run smoke -- https://<new production .vercel.app address>`
   Every line must say PASS. Don't continue until it does.
3. In the **old** project, open **Settings → Domains** and **remove** `life.wishveshujawane.in`. The site stops answering from here on.
4. In the **new** project, open **Settings → Domains → Add** `life.wishveshujawane.in` (Production).
   - If Vercel asks for a **TXT** record to prove you own the domain, add it at your domain provider.
   - If Vercel shows a different **CNAME** or **A** record from the one your domain provider has now, change it to Vercel's.
5. Wait until the domain shows **Valid Configuration** and the certificate (HTTPS) is issued. This usually takes a few minutes; a DNS change can take longer.

Nothing else changes for production: the Supabase Vault, `PROD_APP_URL` in GitHub, the planner and your devices all keep the same address and secrets.

### 10.7 Checks after the move
1. Run `npm run smoke -- https://life.wishveshujawane.in`. Every line must say PASS.
2. Open the Board: it loads with your data. If you're asked to sign in, sign in.
3. **Settings → System:** every line is OK or explained.
4. **Scheduler:** after 30 minutes, the Board doesn't show "Scheduled jobs aren't running", and the `job_runs` table in the production Supabase project has new `tick:…` rows.
5. **Settings → Notifications → Send test:** the notification arrives.
6. In the planner, press **Sync to PLOS**: "Already up to date" or "Synced".
7. **Clean up the old project:** open **Settings → Git → Disconnect**, so pushes no longer try to build there.

**If production doesn't work:**
- **The new build has a problem:** in the new project, open **Deployments**, pick an earlier Ready production deployment and click **Promote to Production**.
- **A setting is wrong:** fix it in **Settings → Environment Variables**, then **Redeploy**.
- **Moving back to the old account only works if its team isn't paused.** Remove the domain from the new project and add it back to the old one.

Tell the agent which check failed and what you saw. Never paste secrets into the chat.

### 10.8 Later, and if a value is lost
**After a week without problems:**
- Delete the old project (**Settings → Advanced → Delete Project**). Deleting the old account is up to you.
- Keep other projects (such as the one with the 2-minute job) out of the new account. They would share PLOS's free allowance again (ARCHITECTURE §16.4).

**If you've lost a value, make a new one and update everything that uses it:**

| Lost value | What to do |
|---|---|
| `APP_SECRET` | Generate a new one (at least 32 characters). The planner's token stops working: make a new token in **Settings → Connections** and paste it in the planner (2.8) |
| `CRON_SECRET` | Generate a new one (at least 16 characters). Also update `plos_cron_secret` in that Supabase project's Vault (section 3) and `CRON_SECRET_PROD` or `CRON_SECRET_STAGING` in GitHub (4.1) |
| VAPID keys | Make a new pair (2.9 B) and set all four values. Set up every device again (2.9 C) |
| `DATABASE_URL`, `DIRECT_URL` | Copy them again from Supabase **Connect**. If you reset the database password, also update `DIRECT_URL_PROD` or `DIRECT_URL_STAGING` in GitHub |
| `SUPABASE_SERVICE_ROLE_KEY` | Copy it again from Supabase **Project Settings → API** |
| `RESEND_API_KEY`, `PORTKEY_API_KEY` | Make a new key in Resend or Portkey and delete the old one there |
| `GITHUB_RELEASES_TOKEN` | Make a new token (8.3) |
| `FCM_*` | Generate a new private key in Firebase (8.4 steps 4–5) |

**Good to know:** the Hobby plan is for personal, non-commercial use, which PLOS is. If the new account is ever paused (402 "Payment required"), the free allowance is used up. Wait for it to reset, or change the plan in Vercel.
