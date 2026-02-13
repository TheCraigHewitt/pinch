/**
 * Wallet creation and management
 * Creates wallets, manages lifecycle, integrates with agent config
 */

import chalk from 'chalk';
import ora from 'ora';
import {
  readConfig,
  writeConfig,
  getWalletConfigPath,
  getPolicyPath,
  getSoulPatchPath,
  getAgentWalletDir,
  listAgentWallets,
  findOpenClawWorkspace,
} from './config.js';
import { execAwal, checkAwalInstalled, getAwalStatus, getWalletAddress } from './awal.js';
import { writeFileSync, existsSync, readFileSync, appendFileSync } from 'fs';
import { join } from 'path';

/**
 * Create a new wallet for an agent
 */
export async function createWallet({ agentName, provider, sessionLimit, network }) {
  console.log(chalk.bold(`\n  Creating wallet for agent ${chalk.cyan(agentName)}...`));
  console.log(chalk.dim(`  Provider: ${provider} | Network: ${network} | Limit: ${sessionLimit} USDC\n`));

  // Check for existing wallet
  const existing = readConfig(getWalletConfigPath(agentName));
  if (existing) {
    console.log(chalk.yellow('  ⚠ Wallet already exists for this agent.'));
    console.log(chalk.dim(`    Created: ${existing.createdAt}`));
    console.log(chalk.dim(`    Provider: ${existing.provider}`));
    console.log(chalk.dim(`    Address: ${existing.address || 'pending auth'}`));
    console.log(chalk.dim('\n    Use --force to recreate, or `pinch status --agent ' + agentName + '` to check status.'));
    return;
  }

  // Provider-specific wallet creation
  if (provider === 'coinbase') {
    await createCoinbaseWallet({ agentName, sessionLimit, network });
  } else {
    console.log(chalk.yellow(`\n  ⚠ Provider "${provider}" not yet supported.`));
    console.log(chalk.dim('    Supported providers: coinbase'));
    console.log(chalk.dim('    Coming soon: nevermined, bankr'));
    return;
  }
}

async function createCoinbaseWallet({ agentName, sessionLimit, network }) {
  // Step 1: Check awal is available
  const spinner = ora('  Checking awal CLI...').start();
  const awalReady = checkAwalInstalled();
  spinner.stop();

  if (!awalReady) {
    console.log(chalk.yellow('  ⚠ awal CLI not found. It will be installed on first use via npx.'));
    console.log(chalk.dim('    You can pre-install with: npm install -g @coinbase/awal'));
  }

  // Step 2: Check auth status
  const statusSpinner = ora('  Checking authentication...').start();
  const status = getAwalStatus();
  statusSpinner.stop();

  let authenticated = false;
  let walletAddress = null;

  if (status.ok && status.data?.auth?.authenticated) {
    authenticated = true;
    // Address comes from a separate command, not from status
    const addrResult = getWalletAddress();
    if (addrResult.ok) {
      walletAddress = addrResult.data || addrResult.raw;
    }
    console.log(chalk.green('  ✓ Already authenticated'));
    console.log(chalk.dim(`    Email: ${status.data.auth.email}`));
    if (walletAddress) console.log(chalk.dim(`    Address: ${walletAddress}`));
  } else {
    console.log(chalk.yellow('  ⚠ Not authenticated with Coinbase AWAL'));
    console.log(chalk.dim('    To authenticate, run:'));
    console.log(chalk.dim(`    npx awal auth login ${agentName}@yourdomain.com`));
    console.log(chalk.dim('    Then verify with the OTP code sent to that email.'));
    console.log(chalk.dim('\n    After authenticating, run this create command again.'));
  }

  // Step 3: Save wallet config
  const config = {
    agentName,
    provider: 'coinbase',
    providerType: 'awal',
    network,
    sessionLimit,
    address: walletAddress,
    authenticated,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  writeConfig(getWalletConfigPath(agentName), config);

  // Step 4: Create default spending policy
  const defaultPolicy = {
    agentName,
    sessionLimit,
    txLimit: Math.min(sessionLimit, 50),
    dailyLimit: sessionLimit * 3,
    requireApprovalAbove: sessionLimit * 0.5,
    allowedRecipients: [],
    blockedTokens: [],
    allowTrades: true,
    allowSends: true,
    createdAt: new Date().toISOString(),
  };

  writeConfig(getPolicyPath(agentName), defaultPolicy);

  // Step 5: Generate SOUL.md wallet personality patch
  generateSoulPatch(agentName, config, defaultPolicy);

  // Step 6: Try to integrate with agent workspace
  const workspace = findOpenClawWorkspace(agentName);
  if (workspace) {
    integrateWithWorkspace(agentName, workspace);
    console.log(chalk.green(`\n  ✓ Integrated with workspace: ${workspace}`));
  } else {
    console.log(chalk.dim(`\n  ℹ No workspace found for "${agentName}".`));
    console.log(chalk.dim('    To integrate, run: pinch install-skill --agent ' + agentName));
  }

  // Summary
  console.log(chalk.green('\n  ✓ Wallet created successfully!\n'));
  console.log(chalk.dim('  Config saved to: ~/.pinch/wallets/' + agentName + '/'));
  console.log(chalk.dim('  Files created:'));
  console.log(chalk.dim('    wallet.json     — wallet configuration'));
  console.log(chalk.dim('    policy.json     — spending policy'));
  console.log(chalk.dim('    SOUL_WALLET.md  — personality patch for SOUL.md'));
  console.log('');
  console.log(chalk.bold('  Next steps:'));
  if (!authenticated) {
    console.log(chalk.dim('    1. npx awal auth login <email>'));
    console.log(chalk.dim('    2. npx awal auth verify <flowId> <code>'));
    console.log(chalk.dim('    3. pinch fund --agent ' + agentName + ' --amount 10'));
  } else {
    console.log(chalk.dim('    1. pinch fund --agent ' + agentName + ' --amount 10'));
    console.log(chalk.dim('    2. pinch send --agent ' + agentName + ' --to vitalik.eth --amount 1'));
  }
  console.log(chalk.dim('    3. pinch history --agent ' + agentName));
}

/**
 * Generate SOUL.md personality patch for wallet behavior
 */
function generateSoulPatch(agentName, config, policy) {
  const soulPatch = `## Wallet Personality

You have a wallet. You can spend, earn, and trade on Base via Coinbase AWAL.

### Financial Identity
- Wallet address: ${config.address || '[pending authentication]'}
- Network: ${config.network}
- Provider: Coinbase Agentic Wallet

### Spending Philosophy
- Be prudent. Every USDC spent should have clear purpose.
- Session spending limit: ${policy.sessionLimit} USDC
- Per-transaction limit: ${policy.txLimit} USDC
- Daily limit: ${policy.dailyLimit} USDC
- Ask for human approval above: ${policy.requireApprovalAbove} USDC
${policy.allowTrades ? '- You may trade tokens when it serves your mission.' : '- Trading is disabled.'}
${policy.allowSends ? '- You may send payments when authorized.' : '- Sending payments is disabled.'}

### Transaction Rules
- Always log transactions to MEMORY.md with: amount, recipient, reason, timestamp.
- Never send to unverified addresses without human confirmation.
- Check your balance before committing to any payment.
- If a service asks for payment, verify the x402 endpoint first.

### Commands Available
\`\`\`
npx awal balance                    # Check your balance
npx awal send <amt> <to>            # Send USDC
npx awal trade <amt> <from> <to>    # Swap tokens
npx awal status                     # Check wallet status
pinch x402 --search <q>   # Find paid APIs
pinch x402-pay <url> --agent ${agentName}  # Pay for API access
\`\`\`
`;

  writeFileSync(getSoulPatchPath(agentName), soulPatch);
}

/**
 * Integrate wallet config with an existing agent workspace
 */
function integrateWithWorkspace(agentName, workspacePath) {
  const soulPath = join(workspacePath, 'SOUL.md');
  const soulPatch = readFileSync(getSoulPatchPath(agentName), 'utf-8');

  if (existsSync(soulPath)) {
    const existingSoul = readFileSync(soulPath, 'utf-8');
    if (!existingSoul.includes('## Wallet Personality')) {
      appendFileSync(soulPath, '\n\n' + soulPatch);
      console.log(chalk.dim('  → Appended wallet personality to SOUL.md'));
    }
  }

  // Create/update MEMORY.md section
  const memoryPath = join(workspacePath, 'MEMORY.md');
  if (existsSync(memoryPath)) {
    const existingMemory = readFileSync(memoryPath, 'utf-8');
    if (!existingMemory.includes('## Wallet Transactions')) {
      appendFileSync(memoryPath, '\n\n## Wallet Transactions\n\n_Transaction log will appear here._\n');
      console.log(chalk.dim('  → Added wallet transactions section to MEMORY.md'));
    }
  }
}

/**
 * Get wallet status for an agent
 */
export async function getWalletStatus(agentName, opts = {}) {
  const config = readConfig(getWalletConfigPath(agentName));
  if (!config) {
    console.log(chalk.red(`\n✗ No wallet found for agent "${agentName}"`));
    return;
  }

  const policy = readConfig(getPolicyPath(agentName));

  // Get live status from AWAL
  const liveStatus = getAwalStatus();

  const status = {
    agent: agentName,
    wallet: {
      provider: config.provider,
      network: config.network,
      address: config.address,
      authenticated: liveStatus.ok && liveStatus.data?.auth?.authenticated,
    },
    policy: policy ? {
      sessionLimit: policy.sessionLimit,
      txLimit: policy.txLimit,
      dailyLimit: policy.dailyLimit,
      requireApprovalAbove: policy.requireApprovalAbove,
    } : null,
    createdAt: config.createdAt,
  };

  if (opts.json) {
    console.log(JSON.stringify(status, null, 2));
    return;
  }

  console.log(chalk.bold(`\n  Agent: ${chalk.cyan(agentName)}`));
  console.log(chalk.dim('  ─'.repeat(25)));
  console.log(`  Provider:      ${config.provider}`);
  console.log(`  Network:       ${config.network}`);
  console.log(`  Address:       ${config.address || chalk.yellow('pending auth')}`);
  console.log(`  Authenticated: ${status.wallet.authenticated ? chalk.green('yes') : chalk.red('no')}`);
  console.log(`  Created:       ${new Date(config.createdAt).toLocaleDateString()}`);

  if (policy) {
    console.log(chalk.dim('\n  Spending Policy:'));
    console.log(`  Session limit:    ${policy.sessionLimit} USDC`);
    console.log(`  Per-tx limit:     ${policy.txLimit} USDC`);
    console.log(`  Daily limit:      ${policy.dailyLimit} USDC`);
    console.log(`  Approval above:   ${policy.requireApprovalAbove} USDC`);
  }
  console.log('');
}

/**
 * List all agent wallets
 */
export async function listWallets(opts = {}) {
  const wallets = listAgentWallets();

  if (wallets.length === 0) {
    console.log(chalk.dim('\n  No wallets found.'));
    console.log(chalk.dim('  Create one with: pinch create --agent <name> --provider coinbase'));
    return;
  }

  if (opts.json) {
    console.log(JSON.stringify(wallets, null, 2));
    return;
  }

  console.log(chalk.bold(`\n  ${wallets.length} agent wallet(s):\n`));

  for (const w of wallets) {
    const status = w.config.authenticated ? chalk.green('●') : chalk.red('●');
    console.log(`  ${status} ${chalk.bold(w.agentName)}`);
    console.log(chalk.dim(`    ${w.config.provider} | ${w.config.network} | limit: ${w.policy?.sessionLimit || '?'} USDC`));
    if (w.config.address) {
      console.log(chalk.dim(`    ${w.config.address}`));
    }
    console.log('');
  }
}
