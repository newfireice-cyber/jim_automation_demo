#!/usr/bin/env bash
# Run every check that does not need WhatsApp, Google or Telegram.
set -euo pipefail
root="$(cd "$(dirname "$0")" && pwd)"

echo "== WhatsApp bot =="
(cd "$root/whatsapp-n8n-bot" && node --test)

echo "== Seller profit tracker =="
(cd "$root/seller-profit-tracker" && node --test)

echo "== Price monitor =="
if [[ -x "$root/price-monitor-python/.venv/bin/python" ]]; then
  py="$root/price-monitor-python/.venv/bin/python"
else
  py="$(command -v python3)"
fi
(cd "$root/price-monitor-python" && "$py" -m unittest discover -s tests -v)

echo "All demo checks passed."
