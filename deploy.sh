#!/usr/bin/env bash
# Run on the VPS: /var/www/qc.digitalmojo.in/deploy.sh
set -euo pipefail

# Braces make bash read the whole script first, so git pull can safely update this file.
{
  cd "$(dirname "$0")"
  git pull --ff-only
  # Without these values the build succeeds but the site is broken.
  grep -qs VITE_SUPABASE_URL .env* || { echo "No .env with VITE_SUPABASE_URL here. Not building."; exit 1; }
  npm ci
  npm run build
  echo "Deployed $(git log -1 --format='%h %s')"
  exit
}
