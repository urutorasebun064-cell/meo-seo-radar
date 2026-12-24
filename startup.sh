#!/bin/sh
set -eu
cd /workspace
# Grok app runtime: start on 8080
if curl -sf -o /dev/null --max-time 2 http://127.0.0.1:8080/; then
  exit 0
fi
npm install --silent || true
npm run dev >> /tmp/app-startup.log 2>&1 &
