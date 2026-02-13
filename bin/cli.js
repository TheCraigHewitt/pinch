#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import { createWallet, listWallets, getWalletStatus } from '../lib/wallet.js';
import { setPolicy, getPolicy, validateTransaction } from '../lib/policy.js';
import { getHistory, recordTransaction } from '../lib/history.js';
import {
  fundWallet, sendPayment, tradeTokens, getBalance,
  x402BazaarList, x402BazaarSearch, x402Details, x402Pay,
} from '../lib/awal.js';
import { runInteractiveSetup } from '../lib/setup.js';

const program = new Command();

const BANNER = `
${chalk.red('🦞')} ${chalk.bold('Pinch')} ${chalk.dim('v0.1.0')}
${chalk.dim('One command to give any agent an agentic wallet')}
`;

program
  .name('pinch')
  .description('Pinch CLI — agentic wallets for AI agents')
  .version('0.1.0')
  .hook('preAction', () => {
    console.log(BANNER);
  });

// ─── CREATE ────────────────────────────────────────────────────────
program
  .command('create')
  .description('Create a new wallet for an agent')
  .requiredOption('--agent <name>', 'Agent name')
  .option('--provider <provider>', 'Wallet provider', 'coinbase')
  .option('--limit <amount>', 'Session spending limit in USDC', '100')
  .option('--network <network>', 'Network to use', 'base')
  .option('--testnet', 'Use testnet (base-sepolia)')
  .action(async (opts) => {
    await createWallet({
      agentName: opts.agent,
      provider: opts.provider,
      sessionLimit: parseFloat(opts.limit),
      network: opts.testnet ? 'base-sepolia' : opts.network,
    });
  });

// ─── SETUP (interactive) ──────────────────────────────────────────
program
  .command('setup')
  .description('Interactive wallet setup with spending policy prompts')
  .requiredOption('--agent <name>', 'Agent name')
  .action(async (opts) => {
    await runInteractiveSetup(opts.agent);
  });

// ─── STATUS ────────────────────────────────────────────────────────
program
  .command('status')
  .description('Check wallet status for an agent')
  .option('--agent <name>', 'Agent name (shows all if omitted)')
  .option('--json', 'Output as JSON')
  .action(async (opts) => {
    if (opts.agent) {
      await getWalletStatus(opts.agent, { json: opts.json });
    } else {
      await listWallets({ json: opts.json });
    }
  });

// ─── BALANCE ───────────────────────────────────────────────────────
program
  .command('balance')
  .description('Check wallet balance')
  .requiredOption('--agent <name>', 'Agent name')
  .option('--json', 'Output as JSON')
  .action(async (opts) => {
    await getBalance(opts.agent, { json: opts.json });
  });

// ─── FUND ──────────────────────────────────────────────────────────
program
  .command('fund')
  .description('Show funding instructions for an agent wallet')
  .requiredOption('--agent <name>', 'Agent name')
  .action(async (opts) => {
    await fundWallet(opts.agent);
  });

// ─── SEND ──────────────────────────────────────────────────────────
program
  .command('send')
  .description('Send USDC from agent wallet')
  .requiredOption('--agent <name>', 'Agent name')
  .requiredOption('--to <address>', 'Recipient address or ENS')
  .requiredOption('--amount <usdc>', 'Amount in USDC')
  .option('--memo <text>', 'Transaction memo')
  .option('--force', 'Skip policy check')
  .action(async (opts) => {
    // Policy check
    if (!opts.force) {
      const policyOk = await validateTransaction(opts.agent, {
        type: 'send',
        amount: parseFloat(opts.amount),
        to: opts.to,
      });
      if (!policyOk) {
        console.log(chalk.red('\n✗ Transaction blocked by spending policy.'));
        console.log(chalk.dim('  Use --force to override, or adjust policy with: pinch policy --agent ' + opts.agent));
        process.exit(1);
      }
    }

    await sendPayment(opts.agent, {
      to: opts.to,
      amount: parseFloat(opts.amount),
      memo: opts.memo,
    });
  });

// ─── TRADE ─────────────────────────────────────────────────────────
program
  .command('trade')
  .description('Trade tokens from agent wallet')
  .requiredOption('--agent <name>', 'Agent name')
  .requiredOption('--amount <number>', 'Amount to trade')
  .requiredOption('--from <token>', 'Token to sell')
  .requiredOption('--to <token>', 'Token to buy')
  .action(async (opts) => {
    await tradeTokens(opts.agent, {
      amount: parseFloat(opts.amount),
      fromToken: opts.from,
      toToken: opts.to,
    });
  });

// ─── POLICY ────────────────────────────────────────────────────────
program
  .command('policy')
  .description('View or set spending policy for an agent')
  .requiredOption('--agent <name>', 'Agent name')
  .option('--set', 'Interactive policy editor')
  .option('--session-limit <usdc>', 'Max spend per session')
  .option('--tx-limit <usdc>', 'Max per transaction')
  .option('--daily-limit <usdc>', 'Max daily spend')
  .option('--allowed-recipients <addresses>', 'Comma-separated allowed addresses')
  .option('--blocked-tokens <tokens>', 'Comma-separated blocked tokens')
  .option('--require-approval-above <usdc>', 'Require human approval above this amount')
  .option('--json', 'Output as JSON')
  .action(async (opts) => {
    if (opts.set || opts.sessionLimit || opts.txLimit || opts.dailyLimit) {
      await setPolicy(opts.agent, {
        sessionLimit: opts.sessionLimit ? parseFloat(opts.sessionLimit) : undefined,
        txLimit: opts.txLimit ? parseFloat(opts.txLimit) : undefined,
        dailyLimit: opts.dailyLimit ? parseFloat(opts.dailyLimit) : undefined,
        allowedRecipients: opts.allowedRecipients?.split(',').map(s => s.trim()),
        blockedTokens: opts.blockedTokens?.split(',').map(s => s.trim()),
        requireApprovalAbove: opts.requireApprovalAbove ? parseFloat(opts.requireApprovalAbove) : undefined,
        interactive: opts.set && !opts.sessionLimit,
      });
    } else {
      await getPolicy(opts.agent, { json: opts.json });
    }
  });

// ─── HISTORY ───────────────────────────────────────────────────────
program
  .command('history')
  .description('View transaction history for an agent')
  .requiredOption('--agent <name>', 'Agent name')
  .option('--limit <n>', 'Number of transactions to show', '20')
  .option('--type <type>', 'Filter by type: send, trade, fund, all', 'all')
  .option('--since <date>', 'Show transactions since date (YYYY-MM-DD)')
  .option('--json', 'Output as JSON')
  .option('--sync', 'Sync with MEMORY.md')
  .action(async (opts) => {
    await getHistory(opts.agent, {
      limit: parseInt(opts.limit),
      type: opts.type,
      since: opts.since,
      json: opts.json,
      syncMemory: opts.sync,
    });
  });

// ─── x402 ─────────────────────────────────────────────────────────
program
  .command('x402')
  .description('Browse the x402 bazaar of paid API services')
  .option('--search <query>', 'Search for services')
  .action(async (opts) => {
    if (opts.search) {
      await x402BazaarSearch(opts.search);
    } else {
      await x402BazaarList();
    }
  });

program
  .command('x402-details')
  .description('Check x402 payment requirements for a URL')
  .argument('<url>', 'URL of the x402-enabled endpoint')
  .option('--json', 'Output as JSON')
  .action(async (url, opts) => {
    await x402Details(url, { json: opts.json });
  });

program
  .command('x402-pay')
  .description('Make an x402 payment request')
  .argument('<url>', 'URL of the x402-enabled endpoint')
  .requiredOption('--agent <name>', 'Agent name (for policy checking)')
  .option('-X, --method <method>', 'HTTP method', 'GET')
  .option('-d, --data <json>', 'Request body as JSON')
  .option('-q, --query <params>', 'Query parameters as JSON')
  .option('--max-amount <amount>', 'Maximum USDC amount (atomic units)')
  .option('--json', 'Output as JSON')
  .action(async (url, opts) => {
    await x402Pay(opts.agent, url, {
      method: opts.method,
      data: opts.data,
      query: opts.query,
      maxAmount: opts.maxAmount,
      json: opts.json,
    });
  });

// ─── LIST ──────────────────────────────────────────────────────────
program
  .command('list')
  .description('List all agent wallets')
  .option('--json', 'Output as JSON')
  .action(async (opts) => {
    await listWallets({ json: opts.json });
  });

// ─── SKILL INSTALL ─────────────────────────────────────────────────
program
  .command('install-skill')
  .description('Install the wallet skill into an agent workspace')
  .option('--workspace <path>', 'Agent workspace path', '.')
  .option('--agent <name>', 'Specific agent to install for')
  .action(async (opts) => {
    const { installSkill } = await import('../lib/skill-installer.js');
    await installSkill(opts.workspace, opts.agent);
  });

program.parse();
