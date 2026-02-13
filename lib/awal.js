/**
 * AWAL CLI Wrapper
 * Wraps Coinbase's `npx awal` with Pinch-specific enhancements
 */

import { execSync, exec } from 'child_process';
import chalk from 'chalk';
import ora from 'ora';
import {
  readConfig,
  getWalletConfigPath,
  getHistoryPath,
  appendJsonlSync,
} from './config.js';
import { validateTransaction } from './policy.js';

/**
 * Extract JSON from output that may contain spinner text before the JSON
 */
function extractJson(text) {
  const trimmed = text.trim();
  // Find the first { or [ that starts a JSON value
  const objStart = trimmed.indexOf('{');
  const arrStart = trimmed.indexOf('[');
  // Also handle bare quoted strings (e.g. awal address returns "0x...")
  const strStart = trimmed.indexOf('"');

  const candidates = [objStart, arrStart, strStart].filter(i => i >= 0);
  if (candidates.length === 0) return null;

  const start = Math.min(...candidates);
  return JSON.parse(trimmed.slice(start));
}

/**
 * Execute an awal CLI command and return parsed output
 */
export function execAwal(args, { json = true, timeout = 30000 } = {}) {
  const cmd = `npx awal ${args}${json ? ' --json' : ''}`;

  try {
    const output = execSync(cmd, {
      encoding: 'utf-8',
      timeout,
      env: { ...process.env },
    });

    if (json) {
      try {
        return { ok: true, data: extractJson(output) };
      } catch {
        return { ok: true, raw: output.trim() };
      }
    }
    return { ok: true, raw: output.trim() };
  } catch (err) {
    return {
      ok: false,
      error: err.stderr?.trim() || err.message,
      exitCode: err.status,
    };
  }
}

/**
 * Execute awal command async (for long-running ops)
 */
export function execAwalAsync(args, { json = true } = {}) {
  return new Promise((resolve) => {
    const cmd = `npx awal ${args}${json ? ' --json' : ''}`;

    exec(cmd, { encoding: 'utf-8', timeout: 60000 }, (err, stdout, stderr) => {
      if (err) {
        resolve({
          ok: false,
          error: stderr?.trim() || err.message,
          exitCode: err.code,
        });
        return;
      }

      if (json) {
        try {
          resolve({ ok: true, data: extractJson(stdout) });
        } catch {
          resolve({ ok: true, raw: stdout.trim() });
        }
      } else {
        resolve({ ok: true, raw: stdout.trim() });
      }
    });
  });
}

/**
 * Check if awal CLI is available
 */
export function checkAwalInstalled() {
  try {
    execSync('npx awal --version', { encoding: 'utf-8', timeout: 15000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Get AWAL auth status
 */
export function getAwalStatus() {
  return execAwal('status');
}

/**
 * Initiate AWAL auth login
 */
export function initiateLogin(email) {
  return execAwal(`auth login ${email}`);
}

/**
 * Verify AWAL auth with OTP
 */
export function verifyLogin(flowId, code) {
  return execAwal(`auth verify ${flowId} ${code}`);
}

/**
 * Get wallet balance
 */
export async function getBalance(agentName, opts = {}) {
  const config = readConfig(getWalletConfigPath(agentName));
  if (!config) {
    console.log(chalk.red(`\n✗ No wallet found for agent "${agentName}"`));
    console.log(chalk.dim('  Create one with: pinch create --agent ' + agentName));
    process.exit(1);
  }

  const spinner = ora('Fetching balance...').start();
  const chain = config.network === 'base-sepolia' ? '--chain base-sepolia' : '';
  const result = execAwal(`balance ${chain}`);

  spinner.stop();

  if (!result.ok) {
    console.log(chalk.red(`\n✗ Failed to fetch balance: ${result.error}`));
    return;
  }

  const balances = result.data?.balances;

  if (opts.json) {
    console.log(JSON.stringify({
      agent: agentName,
      provider: config.provider,
      network: config.network,
      address: result.data?.address,
      balances: balances || result.raw,
    }, null, 2));
  } else {
    console.log(chalk.bold(`\n  Agent: ${chalk.cyan(agentName)}`));
    console.log(`  Network: ${config.network}`);
    if (balances) {
      console.log(`  USDC:    ${chalk.green('$' + balances.USDC?.formatted || '0.00')}`);
      console.log(`  ETH:     ${balances.ETH?.formatted || '0.00'}`);
      console.log(`  WETH:    ${balances.WETH?.formatted || '0.00'}`);
    } else {
      console.log(`  Balance: ${chalk.dim(result.raw || 'Unknown')}`);
    }
  }
}

/**
 * Get wallet address from AWAL
 */
export function getWalletAddress() {
  return execAwal('address');
}

/**
 * Show funding instructions for an agent wallet
 */
export async function fundWallet(agentName) {
  const config = readConfig(getWalletConfigPath(agentName));
  if (!config) {
    console.log(chalk.red(`\n✗ No wallet found for agent "${agentName}"`));
    process.exit(1);
  }

  // Get live address
  let address = config.address;
  if (!address) {
    const result = getWalletAddress();
    if (result.ok) {
      address = result.data || result.raw;
    }
  }

  if (!address) {
    console.log(chalk.red('\n✗ Could not determine wallet address. Are you authenticated?'));
    console.log(chalk.dim('  Run: npx awal auth login <email>'));
    return;
  }

  console.log(chalk.bold(`\n  Fund wallet for ${chalk.cyan(agentName)}\n`));
  console.log(`  Send USDC on Base to this address:\n`);
  console.log(`  ${chalk.green(address)}\n`);
  console.log(chalk.dim(`  Network: ${config.network}`));
  console.log(chalk.dim('  Supported tokens: USDC, ETH, WETH'));
  console.log(chalk.dim('\n  After funding, check balance with:'));
  console.log(chalk.dim(`  pinch balance --agent ${agentName}`));
}

/**
 * Send USDC from agent wallet
 */
export async function sendPayment(agentName, { to, amount, memo }) {
  const config = readConfig(getWalletConfigPath(agentName));
  if (!config) {
    console.log(chalk.red(`\n✗ No wallet found for agent "${agentName}"`));
    process.exit(1);
  }

  const spinner = ora(`Sending ${amount} USDC to ${to}...`).start();
  const chain = config.network === 'base-sepolia' ? '--chain base-sepolia' : '';
  const result = execAwal(`send ${amount} ${to} ${chain}`);
  spinner.stop();

  if (!result.ok) {
    console.log(chalk.red(`\n✗ Send failed: ${result.error}`));
    return;
  }

  // Record in history
  appendJsonlSync(getHistoryPath(agentName), {
    type: 'send',
    amount,
    currency: 'USDC',
    to,
    memo: memo || null,
    network: config.network,
    result: result.data || result.raw,
  });

  console.log(chalk.green(`\n✓ Sent ${amount} USDC to ${to}`));
  if (memo) console.log(chalk.dim(`  Memo: ${memo}`));
  if (result.data?.txHash) {
    console.log(chalk.dim(`  TX: ${result.data.txHash}`));
  }
}

/**
 * Trade tokens from agent wallet
 */
export async function tradeTokens(agentName, { amount, fromToken, toToken }) {
  const config = readConfig(getWalletConfigPath(agentName));
  if (!config) {
    console.log(chalk.red(`\n✗ No wallet found for agent "${agentName}"`));
    process.exit(1);
  }

  if (config.network === 'base-sepolia') {
    console.log(chalk.red('\n✗ Trading is only available on Base mainnet'));
    process.exit(1);
  }

  // Policy check for trades
  const policyOk = await validateTransaction(agentName, {
    type: 'trade',
    amount,
    fromToken,
    toToken,
  });

  if (!policyOk) {
    console.log(chalk.red('\n✗ Trade blocked by spending policy'));
    return;
  }

  const spinner = ora(`Trading ${amount} ${fromToken} → ${toToken}...`).start();
  const result = execAwal(`trade ${amount} ${fromToken} ${toToken}`);
  spinner.stop();

  if (!result.ok) {
    console.log(chalk.red(`\n✗ Trade failed: ${result.error}`));
    return;
  }

  // Record in history
  appendJsonlSync(getHistoryPath(agentName), {
    type: 'trade',
    amount,
    fromToken: fromToken.toUpperCase(),
    toToken: toToken.toUpperCase(),
    network: config.network,
    result: result.data || result.raw,
  });

  console.log(chalk.green(`\n✓ Traded ${amount} ${fromToken.toUpperCase()} → ${toToken.toUpperCase()}`));
  if (result.data?.txHash) {
    console.log(chalk.dim(`  TX: ${result.data.txHash}`));
  }
}

// ─── x402 ─────────────────────────────────────────────────────────

/**
 * Browse the x402 bazaar (no --json support)
 */
export async function x402BazaarList(opts = {}) {
  const spinner = ora('Fetching bazaar listings...').start();
  const result = execAwal('x402 bazaar list', { json: false, timeout: 30000 });
  spinner.stop();

  if (!result.ok) {
    console.log(chalk.red(`\n✗ Failed to fetch bazaar: ${result.error}`));
    return;
  }

  console.log(chalk.bold('\n  x402 Bazaar — Paid API Services\n'));
  console.log(result.raw);
}

/**
 * Search the x402 bazaar
 */
export async function x402BazaarSearch(query, opts = {}) {
  const spinner = ora(`Searching bazaar for "${query}"...`).start();
  const result = execAwal(`x402 bazaar search "${query}"`, { json: false, timeout: 30000 });
  spinner.stop();

  if (!result.ok) {
    console.log(chalk.red(`\n✗ Search failed: ${result.error}`));
    return;
  }

  console.log(chalk.bold(`\n  x402 Bazaar — Results for "${query}"\n`));
  console.log(result.raw);
}

/**
 * Get x402 payment details for an endpoint
 */
export async function x402Details(url, opts = {}) {
  const spinner = ora('Discovering payment requirements...').start();
  const result = execAwal(`x402 details ${url}`);
  spinner.stop();

  if (!result.ok) {
    console.log(chalk.red(`\n✗ Failed to get details: ${result.error}`));
    return null;
  }

  const details = result.data;

  if (opts.json) {
    console.log(JSON.stringify(details, null, 2));
    return details;
  }

  console.log(chalk.bold(`\n  x402 Endpoint Details\n`));
  console.log(`  URL:     ${chalk.cyan(url)}`);
  console.log(`  Method:  ${details?.method || 'GET'}`);

  if (details?.accepts?.length > 0) {
    const accept = details.accepts[0];
    const rawAmount = accept.amount || accept.maxAmountRequired || '0';
    const amountUsdc = parseInt(rawAmount) / 1e6;
    console.log(`  Price:   ${chalk.green('$' + amountUsdc.toFixed(4) + ' USDC')}`);
    console.log(`  Network: ${accept.network}`);
    if (details.resource?.description) {
      console.log(`  Desc:    ${details.resource.description}`);
    }
  }
  console.log('');

  return details;
}

/**
 * Make an x402 payment request
 */
export async function x402Pay(agentName, url, opts = {}) {
  const config = readConfig(getWalletConfigPath(agentName));
  if (!config) {
    console.log(chalk.red(`\n✗ No wallet found for agent "${agentName}"`));
    process.exit(1);
  }

  // Get price first so we can policy-check it
  const detailResult = execAwal(`x402 details ${url}`);
  let amount = 0;
  if (detailResult.ok && detailResult.data?.accepts?.length > 0) {
    const accept = detailResult.data.accepts[0];
    amount = parseInt(accept.amount || accept.maxAmountRequired || '0') / 1e6;
  }

  // Policy check
  if (amount > 0) {
    const policyOk = await validateTransaction(agentName, {
      type: 'send',
      amount,
      to: url,
    });
    if (!policyOk) {
      console.log(chalk.red('\n✗ x402 payment blocked by spending policy'));
      return null;
    }
  }

  const spinner = ora(`Paying ${url}...`).start();
  const args = [`x402 pay "${url}"`];
  if (opts.method) args.push(`-X ${opts.method}`);
  if (opts.data) args.push(`-d '${opts.data}'`);
  if (opts.query) args.push(`-q '${opts.query}'`);
  if (opts.headers) args.push(`-h '${opts.headers}'`);
  if (opts.maxAmount) args.push(`--max-amount ${opts.maxAmount}`);

  const result = execAwal(args.join(' '), { timeout: 60000 });
  spinner.stop();

  if (!result.ok) {
    console.log(chalk.red(`\n✗ x402 payment failed: ${result.error}`));
    return null;
  }

  // Record in history
  appendJsonlSync(getHistoryPath(agentName), {
    type: 'x402',
    amount,
    currency: 'USDC',
    url,
    method: opts.method || 'GET',
    network: config.network,
    result: result.data || result.raw,
  });

  if (opts.json) {
    console.log(JSON.stringify(result.data || result.raw, null, 2));
  } else {
    console.log(chalk.green(`\n✓ x402 payment successful`));
    console.log(chalk.dim(`  URL:    ${url}`));
    console.log(chalk.dim(`  Amount: $${amount.toFixed(4)} USDC`));
    if (typeof result.data === 'object') {
      console.log(chalk.dim(`  Response:`));
      console.log(JSON.stringify(result.data, null, 2));
    } else {
      console.log(result.raw);
    }
  }

  return result.data || result.raw;
}
