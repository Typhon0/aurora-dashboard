#!/bin/sh
set -e
# shortcut: the values are pasted into JSON, so a quote in HA_URL or HA_TOKEN
# breaks the file. The token is a JWT and the URL is a plain origin.
cat > /usr/share/nginx/html/config.js <<CONFIG
window.__AURORA_CONFIG__ = {"haUrl":"${HA_URL}","haToken":"${HA_TOKEN}"};
CONFIG
