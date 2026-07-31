#!/bin/zsh

set -u

PROJECT_DIR="${0:A:h}"
PORT="8766"
EDITOR_URL="http://127.0.0.1:${PORT}/prototype/map-editor.html"
LOG_FILE="/tmp/darkenergy-map-editor-server.log"

if ! curl --silent --fail --max-time 1 "${EDITOR_URL}" >/dev/null 2>&1; then
  nohup python3 -m http.server "${PORT}" \
    --bind 127.0.0.1 \
    --directory "${PROJECT_DIR}" \
    >"${LOG_FILE}" 2>&1 &

  for attempt in {1..20}; do
    if curl --silent --fail --max-time 1 "${EDITOR_URL}" >/dev/null 2>&1; then
      break
    fi
    sleep 0.1
  done
fi

open "${EDITOR_URL}"
