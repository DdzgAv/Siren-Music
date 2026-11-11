#!/usr/bin/env bash
set -u

check() {
  local name="$1" port="$2"
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN -ti >/dev/null 2>&1; then
    printf '%-16s %-6s %s\n' "$name" "$port" "运行中"
  else
    printf '%-16s %-6s %s\n' "$name" "$port" "未启动"
  fi
}

check "KuGouMusicApi" 3000
check "BFF" 8787
check "Vite" 8080
echo -n "BFF health: "
curl -s -m 3 http://127.0.0.1:8787/api/health || true
echo
echo "打开：http://localhost:8080"
