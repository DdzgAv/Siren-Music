#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
node "$ROOT/scripts/services.mjs" status
echo -n "BFF health: "
curl -s -m 3 http://127.0.0.1:8787/api/health || true
echo
echo "打开：http://localhost:8080"
