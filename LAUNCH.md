# Launch Content

## Tweet Thread

### Tweet 1 (Main)
I built the first Pinch wallet integration in 4 hours.

One command to give any AI agent an agentic wallet:

```
pinch create --agent=janet --provider=coinbase --limit=100
```

Built on @CoinbaseDev's AWAL, launched literally yesterday.

Here's what it does 🧵

### Tweet 2
Your agent gets:

🦞 A Coinbase agentic wallet on Base
📜 Spending policy (session caps, tx limits, approval thresholds)
🧠 SOUL.md integration — the agent KNOWS its financial constraints
📝 MEMORY.md sync — transaction history persists across sessions
🔧 Pinch skill — the agent can spend, trade, earn

### Tweet 3
The key insight: agents need financial PERSONALITY, not just financial access.

Pinch patches your agent's SOUL.md with spending philosophy:
- "Be prudent. Every USDC spent should have clear purpose."
- Session limits, approval thresholds, blocked tokens
- x402 payment handling rules

### Tweet 4
Multi-provider from day one:

✅ Coinbase AWAL (available now)
🔜 Nevermined
🔜 Bankr

Same CLI, same policy engine, same MEMORY.md integration.
Swap providers without rewiring your agent.

### Tweet 5
Built with:
- Node.js CLI (commander + inquirer)
- Wraps npx awal under the hood
- Stores config in ~/.pinch/wallets/
- JSONL transaction log (append-only)
- Interactive setup wizard

https://pinch.sh | https://github.com/TheCraigHewitt/pinch

@CoinbaseDev — who wants to test this?

---

## Short Version (single tweet)

Built the first Pinch wallet integration in 4 hours.

One command → your agent gets a @CoinbaseDev agentic wallet + spending policy + SOUL.md personality + MEMORY.md transaction history.

```
pinch create --agent=janet --provider=coinbase --limit=100
```

https://pinch.sh

---

## YouTube Script Outline

Title: "I Gave My AI Agent a Crypto Wallet in 4 Hours (Pinch + Coinbase AWAL)"

Hook: "Coinbase just launched something that changes what AI agents can do. Yesterday. And I built the first Pinch integration for it."

1. The problem: Agents can't spend money (30s)
2. What Coinbase AWAL is (60s)
3. What Pinch is for non-technical audience (30s)
4. The build: What I made and why (2min)
   - Demo: create command
   - Demo: spending policy
   - Demo: SOUL.md integration
   - Demo: transaction history
5. Why this matters: Agents as economic actors (60s)
6. What's next: multi-provider, x402 marketplace (30s)
7. CTA: Star the repo, try it yourself (15s)

Total: ~5 minutes
