/**
 * Transaction History
 * Stores history in JSONL, syncs with MEMORY.md
 */

import chalk from 'chalk';
import {
  readJsonl,
  appendJsonlSync,
  getHistoryPath,
  getWalletConfigPath,
  readConfig,
  findOpenClawWorkspace,
} from './config.js';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';

/**
 * Record a transaction (called internally after awal operations)
 */
export function recordTransaction(agentName, tx) {
  appendJsonlSync(getHistoryPath(agentName), tx);

  // Auto-sync to MEMORY.md if workspace exists
  const workspace = findOpenClawWorkspace(agentName);
  if (workspace) {
    syncToMemory(agentName, workspace);
  }
}

/**
 * Get and display transaction history
 */
export async function getHistory(agentName, opts = {}) {
  const config = readConfig(getWalletConfigPath(agentName));
  if (!config) {
    console.log(chalk.red(`\n✗ No wallet found for agent "${agentName}"`));
    return;
  }

  const history = readJsonl(getHistoryPath(agentName));

  // Apply filters
  let filtered = history;

  if (opts.type && opts.type !== 'all') {
    filtered = filtered.filter(tx => tx.type === opts.type);
  }

  if (opts.since) {
    const sinceDate = new Date(opts.since);
    filtered = filtered.filter(tx => new Date(tx._ts) >= sinceDate);
  }

  // Sort newest first
  filtered.sort((a, b) => new Date(b._ts) - new Date(a._ts));

  // Apply limit
  const limited = filtered.slice(0, opts.limit || 20);

  // Sync to MEMORY.md if requested
  if (opts.syncMemory) {
    const workspace = findOpenClawWorkspace(agentName);
    if (workspace) {
      syncToMemory(agentName, workspace);
      console.log(chalk.green('  ✓ Synced to MEMORY.md'));
    } else {
      console.log(chalk.yellow('  ⚠ No workspace found for sync'));
    }
  }

  // Output
  if (opts.json) {
    console.log(JSON.stringify({
      agent: agentName,
      total: history.length,
      filtered: filtered.length,
      showing: limited.length,
      transactions: limited,
    }, null, 2));
    return;
  }

  if (limited.length === 0) {
    console.log(chalk.dim(`\n  No transactions found for ${agentName}.`));
    return;
  }

  console.log(chalk.bold(`\n  Transaction History for ${chalk.cyan(agentName)}`));
  console.log(chalk.dim(`  Showing ${limited.length} of ${filtered.length} transactions\n`));

  // Summary stats
  const stats = computeStats(history);
  console.log(chalk.dim(`  Total spent: ${stats.totalSent.toFixed(2)} USDC | Trades: ${stats.tradeCount} | Sends: ${stats.sendCount}\n`));

  for (const tx of limited) {
    printTransaction(tx);
  }

  console.log('');
}

/**
 * Print a single transaction in formatted output
 */
function printTransaction(tx) {
  const time = new Date(tx._ts).toLocaleString();
  const typeColors = {
    send: chalk.red('↗ SEND'),
    trade: chalk.yellow('⇄ TRADE'),
    fund: chalk.green('↙ FUND'),
    earn: chalk.blue('★ EARN'),
    x402: chalk.magenta('⚡ x402'),
  };

  const typeLabel = typeColors[tx.type] || chalk.dim(tx.type?.toUpperCase() || 'UNKNOWN');

  console.log(`  ${typeLabel}  ${chalk.dim(time)}`);

  switch (tx.type) {
    case 'send':
      console.log(`    ${tx.amount} USDC → ${chalk.cyan(tx.to)}`);
      if (tx.memo) console.log(chalk.dim(`    Memo: ${tx.memo}`));
      break;
    case 'trade':
      console.log(`    ${tx.amount} ${tx.fromToken} → ${tx.toToken}`);
      break;
    case 'x402':
      console.log(`    ${tx.amount} USDC → ${chalk.cyan(tx.url)}`);
      break;
    case 'fund':
      console.log(`    +${tx.amount} USDC`);
      break;
    default:
      console.log(`    ${JSON.stringify(tx)}`);
  }

  if (tx.result?.txHash) {
    console.log(chalk.dim(`    TX: ${tx.result.txHash}`));
  }
  console.log('');
}

/**
 * Compute summary statistics from transaction history
 */
function computeStats(history) {
  let totalSent = 0;
  let totalFunded = 0;
  let tradeCount = 0;
  let sendCount = 0;
  let x402Count = 0;

  for (const tx of history) {
    switch (tx.type) {
      case 'send':
        totalSent += tx.amount || 0;
        sendCount++;
        break;
      case 'trade':
        tradeCount++;
        break;
      case 'x402':
        totalSent += tx.amount || 0;
        x402Count++;
        break;
      case 'fund':
        totalFunded += tx.amount || 0;
        break;
    }
  }

  return { totalSent, totalFunded, tradeCount, sendCount, x402Count };
}

/**
 * Sync transaction history to MEMORY.md in the agent workspace
 * Writes a human-readable transaction log that the agent can reference
 */
function syncToMemory(agentName, workspacePath) {
  const history = readJsonl(getHistoryPath(agentName));
  const memoryPath = join(workspacePath, 'MEMORY.md');

  if (!existsSync(memoryPath)) return;

  const stats = computeStats(history);
  const recent = history.slice(-10).reverse(); // Last 10, newest first

  const walletSection = `## Wallet Transactions

**Summary:** ${history.length} total transactions | ${stats.totalSent.toFixed(2)} USDC sent | ${stats.totalFunded.toFixed(2)} USDC funded | ${stats.tradeCount} trades

### Recent Transactions
${recent.map(tx => {
    const time = new Date(tx._ts).toLocaleDateString();
    switch (tx.type) {
      case 'send':
        return `- **${time}** — Sent ${tx.amount} USDC to ${tx.to}${tx.memo ? ` (${tx.memo})` : ''}`;
      case 'trade':
        return `- **${time}** — Traded ${tx.amount} ${tx.fromToken} → ${tx.toToken}`;
      case 'x402':
        return `- **${time}** — x402 payment ${tx.amount} USDC to ${tx.url}`;
      case 'fund':
        return `- **${time}** — Funded +${tx.amount} USDC`;
      default:
        return `- **${time}** — ${tx.type}: ${tx.amount || '?'}`;
    }
  }).join('\n')}

_Last synced: ${new Date().toISOString()}_
`;

  let memory = readFileSync(memoryPath, 'utf-8');

  // Replace existing wallet section or append
  const walletStart = memory.indexOf('## Wallet Transactions');
  if (walletStart !== -1) {
    const nextSection = memory.indexOf('\n## ', walletStart + 1);
    if (nextSection !== -1) {
      memory = memory.slice(0, walletStart) + walletSection + '\n' + memory.slice(nextSection);
    } else {
      memory = memory.slice(0, walletStart) + walletSection;
    }
  } else {
    memory += '\n\n' + walletSection;
  }

  writeFileSync(memoryPath, memory);
}

/**
 * Generate a transaction report (for dashboard display)
 */
export function generateReport(agentName) {
  const history = readJsonl(getHistoryPath(agentName));
  const stats = computeStats(history);

  // Group by day
  const byDay = {};
  for (const tx of history) {
    const day = new Date(tx._ts).toISOString().split('T')[0];
    if (!byDay[day]) byDay[day] = [];
    byDay[day].push(tx);
  }

  return {
    agent: agentName,
    stats,
    byDay,
    recentTransactions: history.slice(-20).reverse(),
    totalTransactions: history.length,
  };
}
