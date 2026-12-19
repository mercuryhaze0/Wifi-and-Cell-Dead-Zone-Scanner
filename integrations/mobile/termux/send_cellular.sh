#!/data/data/com.termux/files/usr/bin/bash
# Sends the Samsung's *registered* LTE/NR cell reading to the NodeMCU OLED.
# Requires: pkg install termux-api jq curl
# Stop safely with Ctrl+C. Nothing is sent outside the local SignalLab-Cell Wi-Fi.

set -u

BRIDGE_URL="http://192.168.4.1/cell"
DEFAULT_OPERATOR="Airtel"

require_command() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "Missing $1. Run: pkg install termux-api jq curl"
    exit 1
  }
}

for command in termux-telephony-cellinfo termux-telephony-deviceinfo jq curl; do
  require_command "$command"
done

echo "Cellular sender started. Connect to SignalLab-Cell, then leave this open."

while true; do
  cells="$(termux-telephony-cellinfo 2>/dev/null || true)"
  device="$(termux-telephony-deviceinfo 2>/dev/null || true)"
  # The registered entry is the serving cell. LTE exposes rsrp/rsrq; NR exposes
  # ss_rsrp/ss_rsrq/ss_sinr. Android may omit any unavailable field.
  serving="$(printf '%s' "$cells" | jq -c '.[] | select(.registered == true) | select(.type == "lte" or .type == "nr")' | head -n 1)"
  operator="$(printf '%s' "$device" | jq -r '.network_operator_name // empty' 2>/dev/null)"
  [ -n "$operator" ] || operator="$DEFAULT_OPERATOR"

  if [ -z "$serving" ]; then
    echo "No registered LTE/NR cell available yet."
    sleep 2
    continue
  fi

  rat="$(printf '%s' "$serving" | jq -r '.type')"
  if [ "$rat" = "nr" ]; then
    rsrp="$(printf '%s' "$serving" | jq -r '.ss_rsrp // empty')"
    rsrq="$(printf '%s' "$serving" | jq -r '.ss_rsrq // empty')"
    sinr="$(printf '%s' "$serving" | jq -r '.ss_sinr // empty')"
    rat="NR"
  else
    rsrp="$(printf '%s' "$serving" | jq -r '.rsrp // empty')"
    rsrq="$(printf '%s' "$serving" | jq -r '.rsrq // empty')"
    sinr=""
    rat="LTE"
  fi

  if [ -z "$rsrp" ]; then
    echo "$rat registered, but RSRP is unavailable on this phone/API."
    sleep 2
    continue
  fi

  response="$(curl --connect-timeout 2 --max-time 3 -sS -X POST "$BRIDGE_URL" \
    --data-urlencode "operator=$operator" \
    --data-urlencode "rat=$rat" \
    --data-urlencode "rsrp=$rsrp" \
    --data-urlencode "rsrq=$rsrq" \
    --data-urlencode "sinr=$sinr" 2>&1 || true)"
  echo "$(date +%H:%M:%S) $operator $rat RSRP:${rsrp} dBm -> $response"
  sleep 2
done
