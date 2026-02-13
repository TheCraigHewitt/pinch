#!/bin/bash
# Pinch - Helper Scripts
# These can be called by the agent via the skill system

set -e

AGENT_NAME="${1:-default}"
WALLET_DIR="$HOME/.pinch/wallets/$AGENT_NAME"

# Check if wallet exists
check_wallet() {
  if [ ! -f "$WALLET_DIR/wallet.json" ]; then
    echo "ERROR: No wallet found for agent $AGENT_NAME"
    echo "Run: pinch create --agent=$AGENT_NAME"
    exit 1
  fi
}

# Quick balance check (returns just the number)
quick_balance() {
  check_wallet
  npx awal balance --json 2>/dev/null | jq -r '.balance // "unknown"'
}

# Quick status check
quick_status() {
  check_wallet
  npx awal status --json 2>/dev/null | jq -r '.authenticated // false'
}

# Get spending limit remaining (approximate)
spending_remaining() {
  check_wallet
  local limit=$(jq -r '.sessionLimit' "$WALLET_DIR/policy.json")
  local spent=$(jq -s '[.[].amount // 0] | add' "$WALLET_DIR/history.jsonl" 2>/dev/null || echo 0)
  echo $(echo "$limit - $spent" | bc 2>/dev/null || echo "$limit")
}

# Append to MEMORY.md
log_to_memory() {
  local workspace="$2"
  local entry="$3"
  if [ -f "$workspace/MEMORY.md" ]; then
    echo "- **$(date +%Y-%m-%d)** — $entry" >> "$workspace/MEMORY.md"
  fi
}

case "${2:-help}" in
  balance) quick_balance ;;
  status) quick_status ;;
  remaining) spending_remaining ;;
  log) log_to_memory "$@" ;;
  *) echo "Usage: helpers.sh <agent> <balance|status|remaining|log>" ;;
esac
