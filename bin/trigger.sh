#!/usr/bin/env bash
set -euo pipefail

SOCK="/tmp/ai-explainer.sock"
CMD="${1:-trigger}"

if [[ ! -S "$SOCK" ]]; then
  echo "AI Text Explainer is not running (socket not found at $SOCK)." >&2
  exit 1
fi

if command -v python3 >/dev/null 2>&1; then
  python3 - "$SOCK" "$CMD" <<'PY'
import socket
import sys

sock_path = sys.argv[1]
cmd = sys.argv[2]

s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
s.settimeout(1.5)
try:
    s.connect(sock_path)
    s.sendall((cmd + "\n").encode("utf-8"))
    try:
        s.recv(64)
    except socket.timeout:
        pass
finally:
    s.close()
PY
elif command -v node >/dev/null 2>&1; then
  node -e '
const net = require("net");
const sock = process.argv[1];
const cmd = process.argv[2] || "trigger";
const client = net.createConnection(sock, () => {
  client.write(cmd + "\n");
});
client.setTimeout(1500, () => client.destroy());
client.on("data", () => client.end());
client.on("error", (err) => {
  console.error(err.message);
  process.exit(1);
});
' "$SOCK" "$CMD"
elif command -v nc >/dev/null 2>&1; then
  printf '%s\n' "$CMD" | nc -U -w 1 "$SOCK" >/dev/null
else
  echo "Need python3, node, or nc to trigger $SOCK." >&2
  exit 1
fi
