#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN="$ROOT/.run"

kill_pidfile() {
  local name="$1" file="$2"
  if [ -f "$file" ]; then
    local pid
    pid="$(cat "$file")"
    if kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
      echo "已停止 ${name}（pid ${pid}）"
    fi
    rm -f "$file"
  fi
}

kill_port() {
  local name="$1" port="$2"
  local pids
  pids="$(lsof -nP -iTCP:"$port" -sTCP:LISTEN -ti 2>/dev/null || true)"
  if [ -n "$pids" ]; then
    echo "$pids" | xargs kill 2>/dev/null || true
    echo "已停止 ${name}（端口 ${port}）"
  fi
}

kill_pidfile "KuGouMusicApi" "$RUN/kugou-api.pid"
kill_pidfile "BFF" "$RUN/bff.pid"
kill_pidfile "Vite" "$RUN/vite.pid"

# 兜底：pid 文件丢失时按端口停止
for spec in "KuGouMusicApi:3000" "BFF:8787" "Vite:8080"; do
  name="${spec%%:*}"; port="${spec##*:}"
  kill_port "$name" "$port"
done
