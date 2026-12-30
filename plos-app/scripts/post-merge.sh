#!/bin/bash
# Runs in the Replit workspace after a task is merged: installs the web app's
# packages and applies new migrations to the Replit development database only.
set -euo pipefail

cd "$(dirname "$0")/.."

# --no-save: a merge must not rewrite package.json or the lockfile.
# postinstall runs `prisma generate`.
npm install --no-save --no-audit --no-fund

# DIRECT_URL is blanked (as in the "PLOS web" workflow) so that migrations only
# ever reach the workspace's own DATABASE_URL.
DIRECT_URL= npx prisma migrate deploy
