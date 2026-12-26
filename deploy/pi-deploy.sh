#!/usr/bin/env bash
# Runs on the Raspberry Pi every few minutes (cron). If GitHub's `release` branch (moved only by
# passing checks) is ahead of what is running, it builds that commit and switches to it; if the new
# site doesn't answer, it goes back to the one before. The lists in ./data are copied first.
set -euo pipefail
cd "$(dirname "$0")/.."
exec 9>.deploy.lock
flock -n 9 || exit 0
log() { echo "$(date -Is) $*"; }
compose() { docker compose -f deploy/compose.pi.yml "$@"; }
healthy() {
  for _ in $(seq 1 30); do
    curl -fsS -o /dev/null http://127.0.0.1:15190/api/session && return 0
    sleep 2
  done
  return 1
}

git fetch --quiet origin release
want=$(git rev-parse origin/release)
have=$(cat .deployed 2>/dev/null || echo none)
[ "$want" = "$have" ] && exit 0

log "deploying $want (was $have)"
git checkout --quiet --detach "$want"
if [ -f data/wishlist.db ]; then
  mkdir -p data/backups
  cp data/wishlist.db "data/backups/before-deploy-$(date +%Y%m%d-%H%M%S).db"
  ls -1t data/backups/before-deploy-*.db | tail -n +11 | xargs -r rm -f
fi
docker image inspect card-wishlist:current >/dev/null 2>&1 && docker tag card-wishlist:current card-wishlist:previous
if ! docker build --quiet -t card-wishlist:current . >/dev/null; then
  log "build failed; still running $have"
  [ "$have" != none ] && git checkout --quiet --detach "$have"
  exit 1
fi
compose up -d --remove-orphans
if healthy; then
  echo "$want" > .deployed
  log "running $want"
else
  log "new site did not answer; going back to $have"
  if docker image inspect card-wishlist:previous >/dev/null 2>&1; then
    docker tag card-wishlist:previous card-wishlist:current
    [ "$have" != none ] && git checkout --quiet --detach "$have"
    compose up -d
  fi
  exit 1
fi
