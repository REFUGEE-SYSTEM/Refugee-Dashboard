#!/bin/sh
set -eu
MODE="${DASHBOARD_MODE:-registry}"
printf '{"mode":"%s"}\n' "$MODE" > /usr/share/nginx/html/config.json
