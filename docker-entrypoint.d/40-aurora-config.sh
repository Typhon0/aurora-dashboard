#!/bin/sh
set -e
# The values are pasted into a JS object literal, so quotes and backslashes
# must be escaped or the file stops parsing and the dashboard boots empty.
# AURORA_HTML_DIR exists so the script can be exercised outside the image.
escape_json() {
	printf '%s' "$1" | tr -d '\r\n' | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'
}
HTML_DIR="${AURORA_HTML_DIR:-/usr/share/nginx/html}"
cat > "$HTML_DIR/config.js" <<CONFIG
window.__AURORA_CONFIG__ = {"haUrl":"$(escape_json "${HA_URL}")","haToken":"$(escape_json "${HA_TOKEN}")"};
CONFIG
