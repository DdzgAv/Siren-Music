#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN="$ROOT/.run"
API_DIR="${KUGOU_API_DIR:-$HOME/Desktop/KuGouMusicApi}"
mkdir -p "$RUN"

info() { printf '\033[36m[dev-all]\033[0m %s\n' "$*"; }
warn() { printf '\033[33m[dev-all]\033[0m %s\n' "$*"; }

services() { node "$ROOT/scripts/services.mjs" "$@"; }

wait_http() {
  local url="$1" tries=40
  for _ in $(seq 1 "$tries"); do
    if curl -fsS -m 1 "$url" >/dev/null 2>&1; then return 0; fi
    sleep 0.25
  done
  return 1
}

# 1) KuGouMusicApi
busy="$(services busy kugou-api)"
if [ "$busy" = yes ]; then
  info "端口 3000 已占用，跳过"
else
  if [ ! -f "$API_DIR/app.js" ]; then
    warn "找不到 KuGouMusicApi：$API_DIR"
    warn "先执行：git clone https://github.com/MakcRe/KuGouMusicApi.git \"$API_DIR\""
    exit 1
  fi
  info "启动 KuGouMusicApi（${API_DIR}）"
  (
    cd "$API_DIR"
    if [ ! -d node_modules ]; then
      pnpm install --prod
    fi
  )
  services start kugou-api
  if ! wait_http "http://127.0.0.1:3000/"; then
    warn "KuGouMusicApi 没有按时响应，看日志：$RUN/kugou-api.log"
  fi
fi

# 2) BFF
busy="$(services busy bff)"
if [ "$busy" = yes ]; then
  info "端口 8787 已占用，跳过"
else
  info "准备 FastAPI BFF（首次运行会安装锁定的 Python 依赖）"
  cd "$ROOT"
  if ! command -v uv >/dev/null 2>&1; then
    warn "找不到 uv，请安装后重试。只需要本地曲库时可用 pnpm dev。"
    exit 1
  fi
  uv sync --project server --locked --no-dev
  services start bff
  if ! wait_http "http://127.0.0.1:8787/api/health"; then
    warn "FastAPI BFF 没有按时响应，看日志：$RUN/bff.log"
    exit 1
  fi
fi

# 3) Vite
busy="$(services busy vite)"
if [ "$busy" = yes ]; then
  info "端口 8080 已占用，跳过"
else
  info "启动 Vite"
  cd "$ROOT"
  services start vite
  if ! wait_http "http://localhost:8080/"; then
    warn "前端没有按时响应，看日志：$RUN/vite.log"
  fi
fi

echo
info "服务状态："
"$ROOT/scripts/status-all.sh" || true
echo
info "打开：http://localhost:8080"
info "停止：pnpm stop:all    日志：$RUN/"
