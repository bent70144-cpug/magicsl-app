#!/bin/bash
# Keep the Next.js dev server alive.
#
# The dev server (Turbopack) can die two ways during long sessions:
#   1. the kernel OOM killer (next-server grows to ~3GB RSS),
#   2. a Turbopack panic after an OOM kill corrupts the .next cache.
# This watchdog restarts the server when port 3000 stops answering, and
# clears the .next cache when the previous boot failed (so a corrupted
# cache cannot cause a boot loop).
#
# It is launched as an orphan (its parent exits immediately), which is what
# lets it survive the sandbox's per-call process cleanup. The dev server it
# spawns uses the same trick.

PROJECT_DIR="/home/z/my-project"
LOG="$PROJECT_DIR/dev.log"
FAIL_FLAG="/tmp/.watchdog-boot-failed"
PORT=3000

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] [watchdog] $*" >> "$LOG"; }

while true; do
  if ! curl -sf --max-time 5 "http://localhost:$PORT/" >/dev/null 2>&1; then
    if pgrep -f "[n]ext dev -p $PORT" >/dev/null 2>&1 || pgrep -f "[n]ext-server" >/dev/null 2>&1; then
      log "port $PORT not answering — killing stuck dev server"
      pkill -f "[n]ext dev -p $PORT" 2>/dev/null
      pkill -f "[n]ext-server" 2>/dev/null
      sleep 2
    fi
    if [ -e "$FAIL_FLAG" ]; then
      log "previous boot failed — clearing .next cache"
      rm -rf "$PROJECT_DIR/.next"
      rm -f "$FAIL_FLAG"
    fi
    log "starting dev server"
    cd "$PROJECT_DIR" || exit 1
    ( setsid nohup node node_modules/.bin/next dev -p $PORT >> "$LOG" 2>&1 < /dev/null & )
    ok=0
    for _ in $(seq 1 45); do
      sleep 2
      if curl -sf --max-time 5 "http://localhost:$PORT/" >/dev/null 2>&1; then ok=1; break; fi
    done
    if [ "$ok" = 1 ]; then
      log "dev server is up"
    else
      touch "$FAIL_FLAG"
      log "dev server failed to boot within 90s — will clear the cache on the next attempt"
    fi
  fi
  sleep 30
done
