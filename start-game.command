#!/bin/zsh

set -u

PROJECT_DIR="${0:A:h}"
PORT="8766"
GAME_URL="http://127.0.0.1:${PORT}/prototype/index.html"
LOG_FILE="/tmp/darkenergy-game-server.log"

if ! curl --silent --fail --max-time 1 "${GAME_URL}" >/dev/null 2>&1; then
  nohup python3 -m http.server "${PORT}" \
    --bind 127.0.0.1 \
    --directory "${PROJECT_DIR}" \
    >"${LOG_FILE}" 2>&1 &

  for attempt in {1..20}; do
    if curl --silent --fail --max-time 1 "${GAME_URL}" >/dev/null 2>&1; then
      break
    fi
    sleep 0.1
  done
fi

if curl --silent --fail --max-time 1 "${GAME_URL}" >/dev/null 2>&1; then
  open "${GAME_URL}"
else
  echo "Не удалось запустить игру."
  echo "Подробности: ${LOG_FILE}"
  read "?Нажмите Enter, чтобы закрыть окно."
  exit 1
fi
