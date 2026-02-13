/**
 * Spending Policy Management
 * Integrates with SOUL.md for spending personality
 */

import chalk from 'chalk';
import inquirer from 'inquirer';
import {
  readConfig,
  writeConfig,
  readJsonl,
  getPolicyPath,
  getSoulPatchPath,
  getWalletConfigPath,
  getHistoryPath,
  findOpenClawWorkspace,
} from './config.js';
import { writeFileSync, readFileSync, existsSync, appendFileSync } from 'fs';
import { join } from 'path';

/**
 * Get current spending policy for an agent
 */
export async function getPolicy(agentName, opts = {}) {
  const policy = readConfig(getPolicyPath(agentName));

  if (!policy) {
    console.log(chalk.red(`\n✗ No policy found for agent "${agentName}"`));
    console.log(chalk.dim('  Create a wallet first: pinch create --agent ' + agentName));
    return null;
  }

  if (opts.json) {
    console.log(JSON.stringify(policy, null, 2));
    return policy;
  }

  console.log(chalk.bold(`\n  Spending Policy for ${chalk.cyan(agentName)}\n`));
  console.log(`  Session limit:        ${chalk.green(policy.sessionLimit + ' USDC')}`);
  console.log(`  Per-transaction limit: ${chalk.green(policy.txLimit + ' USDC')}`);
  console.log(`  Daily limit:          ${chalk.green(policy.dailyLimit + ' USDC')}`);
  console.log(`  Approval required:    Above ${chalk.yellow(policy.requireApprovalAbove + ' USDC')}`);
  console.log(`  Trading allowed:      ${policy.allowTrades ? chalk.green('yes') : chalk.red('no')}`);
  console.log(`  Sending allowed:      ${policy.allowSends ? chalk.green('yes') : chalk.red('no')}`);

  if (policy.allowedRecipients?.length > 0) {
    console.log(chalk.dim('\n  Allowed recipients:'));
    policy.allowedRecipients.forEach(r => console.log(chalk.dim(`    • ${r}`)));
  }

  if (policy.blockedTokens?.length > 0) {
    console.log(chalk.dim('\n  Blocked tokens:'));
    policy.blockedTokens.forEach(t => console.log(chalk.dim(`    • ${t}`)));
  }

  console.log('');
  return policy;
}

/**
 * Set or update spending policy
 */
export async function setPolicy(agentName, updates) {
  const existing = readConfig(getPolicyPath(agentName));

  if (!existing) {
    console.log(chalk.red(`\n✗ No wallet found for agent "${agentName}"`));
    return;
  }

  let newPolicy;

  if (updates.interactive) {
    newPolicy = await interactivePolicyEditor(agentName, existing);
  } else {
    newPolicy = { ...existing };
    if (updates.sessionLimit !== undefined) newPolicy.sessionLimit = updates.sessionLimit;
    if (updates.txLimit !== undefined) newPolicy.txLimit = updates.txLimit;
    if (updates.dailyLimit !== undefined) newPolicy.dailyLimit = updates.dailyLimit;
    if (updates.requireApprovalAbove !== undefined) newPolicy.requireApprovalAbove = updates.requireApprovalAbove;
    if (updates.allowedRecipients !== undefined) newPolicy.allowedRecipients = updates.allowedRecipients;
    if (updates.blockedTokens !== undefined) newPolicy.blockedTokens = updates.blockedTokens;
    newPolicy.updatedAt = new Date().toISOString();
  }

  writeConfig(getPolicyPath(agentName), newPolicy);

  // Regenerate SOUL patch
  regenerateSoulPatch(agentName, newPolicy);

  console.log(chalk.green(`\n✓ Policy updated for ${agentName}`));
  console.log(chalk.dim('  SOUL_WALLET.md regenerated.'));

  // Try to update workspace SOUL.md
  const workspace = findOpenClawWorkspace(agentName);
  if (workspace) {
    updateWorkspaceSoul(agentName, workspace);
    console.log(chalk.dim('  Workspace SOUL.md updated.'));
  }
}

/**
 * Interactive policy editor
 */
async function interactivePolicyEditor(agentName, existing) {
  console.log(chalk.bold(`\n  Spending Policy Editor for ${chalk.cyan(agentName)}\n`));

  const answers = await inquirer.prompt([
    {
      type: 'number',
      name: 'sessionLimit',
      message: 'Max spend per session (USDC):',
      default: existing.sessionLimit,
    },
    {
      type: 'number',
      name: 'txLimit',
      message: 'Max per transaction (USDC):',
      default: existing.txLimit,
    },
    {
      type: 'number',
      name: 'dailyLimit',
      message: 'Max daily spend (USDC):',
      default: existing.dailyLimit,
    },
    {
      type: 'number',
      name: 'requireApprovalAbove',
      message: 'Require human approval above (USDC):',
      default: existing.requireApprovalAbove,
    },
    {
      type: 'confirm',
      name: 'allowTrades',
      message: 'Allow token trading?',
      default: existing.allowTrades ?? true,
    },
    {
      type: 'confirm',
      name: 'allowSends',
      message: 'Allow sending USDC?',
      default: existing.allowSends ?? true,
    },
    {
      type: 'input',
      name: 'allowedRecipients',
      message: 'Allowed recipient addresses (comma-separated, empty for any):',
      default: existing.allowedRecipients?.join(', ') || '',
    },
    {
      type: 'input',
      name: 'blockedTokens',
      message: 'Blocked tokens (comma-separated, empty for none):',
      default: existing.blockedTokens?.join(', ') || '',
    },
  ]);

  return {
    ...existing,
    sessionLimit: answers.sessionLimit,
    txLimit: answers.txLimit,
    dailyLimit: answers.dailyLimit,
    requireApprovalAbove: answers.requireApprovalAbove,
    allowTrades: answers.allowTrades,
    allowSends: answers.allowSends,
    allowedRecipients: answers.allowedRecipients
      ? answers.allowedRecipients.split(',').map(s => s.trim()).filter(Boolean)
      : [],
    blockedTokens: answers.blockedTokens
      ? answers.blockedTokens.split(',').map(s => s.trim()).filter(Boolean)
      : [],
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Validate a transaction against the spending policy
 * Returns true if transaction is allowed
 */
export async function validateTransaction(agentName, tx) {
  const policy = readConfig(getPolicyPath(agentName));

  if (!policy) {
    // No policy = no restrictions
    return true;
  }

  const violations = [];

  // Check transaction type allowed
  if (tx.type === 'send' && !policy.allowSends) {
    violations.push('Sending is disabled for this agent');
  }
  if (tx.type === 'trade' && !policy.allowTrades) {
    violations.push('Trading is disabled for this agent');
  }

  // Check per-transaction limit
  if (tx.amount > policy.txLimit) {
    violations.push(`Amount ${tx.amount} USDC exceeds per-transaction limit of ${policy.txLimit} USDC`);
  }

  // Check cumulative session limit (all spending since last policy reset)
  const history = readJsonl(getHistoryPath(agentName));
  const sessionStart = policy.updatedAt || policy.createdAt;
  const sessionSpend = history
    .filter(h => (h.type === 'send' || h.type === 'trade' || h.type === 'x402') && h._ts >= sessionStart)
    .reduce((sum, h) => sum + (h.amount || 0), 0);

  if (sessionSpend + tx.amount > policy.sessionLimit) {
    violations.push(`This transaction would bring session spend to ${(sessionSpend + tx.amount).toFixed(2)} USDC, exceeding session limit of ${policy.sessionLimit} USDC (already spent: ${sessionSpend.toFixed(2)})`);
  }

  // Check daily limit
  const todayStart = new Date().toISOString().split('T')[0];
  const dailySpend = history
    .filter(h => (h.type === 'send' || h.type === 'trade' || h.type === 'x402') && h._ts >= todayStart)
    .reduce((sum, h) => sum + (h.amount || 0), 0);

  if (dailySpend + tx.amount > policy.dailyLimit) {
    violations.push(`This transaction would bring daily spend to ${(dailySpend + tx.amount).toFixed(2)} USDC, exceeding daily limit of ${policy.dailyLimit} USDC (already spent today: ${dailySpend.toFixed(2)})`);
  }

  // Check blocked tokens
  if (policy.blockedTokens?.length > 0) {
    const token = tx.toToken || tx.fromToken || '';
    if (policy.blockedTokens.some(t => t.toLowerCase() === token.toLowerCase())) {
      violations.push(`Token ${token} is blocked by policy`);
    }
  }

  // Check allowed recipients
  if (tx.type === 'send' && policy.allowedRecipients?.length > 0) {
    if (!policy.allowedRecipients.some(r =>
      r.toLowerCase() === tx.to?.toLowerCase()
    )) {
      violations.push(`Recipient ${tx.to} is not in the allowed recipients list`);
    }
  }

  // Check approval threshold
  if (tx.amount > policy.requireApprovalAbove) {
    violations.push(`Amount ${tx.amount} USDC requires human approval (threshold: ${policy.requireApprovalAbove} USDC)`);
  }

  if (violations.length > 0) {
    console.log(chalk.red('\n  Policy violations:'));
    violations.forEach(v => console.log(chalk.red(`    ✗ ${v}`)));
    return false;
  }

  return true;
}

/**
 * Regenerate the SOUL_WALLET.md patch file
 */
function regenerateSoulPatch(agentName, policy) {
  const config = readConfig(getWalletConfigPath(agentName));

  const soulPatch = `## Wallet Personality

You have a wallet. You can spend, earn, and trade on Base via Coinbase AWAL.

### Financial Identity
- Wallet address: ${config?.address || '[pending authentication]'}
- Network: ${config?.network || 'base'}
- Provider: Coinbase Agentic Wallet

### Spending Philosophy
- Be prudent. Every USDC spent should have clear purpose.
- Session spending limit: ${policy.sessionLimit} USDC
- Per-transaction limit: ${policy.txLimit} USDC
- Daily limit: ${policy.dailyLimit} USDC
- Ask for human approval above: ${policy.requireApprovalAbove} USDC
${policy.allowTrades ? '- You may trade tokens when it serves your mission.' : '- Trading is disabled.'}
${policy.allowSends ? '- You may send payments when authorized.' : '- Sending payments is disabled.'}
${policy.allowedRecipients?.length > 0 ? `- Only send to approved addresses: ${policy.allowedRecipients.join(', ')}` : ''}
${policy.blockedTokens?.length > 0 ? `- Never trade these tokens: ${policy.blockedTokens.join(', ')}` : ''}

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
 * Update SOUL.md in the agent workspace
 */
function updateWorkspaceSoul(agentName, workspacePath) {
  const soulPath = join(workspacePath, 'SOUL.md');
  const soulPatch = readFileSync(getSoulPatchPath(agentName), 'utf-8');

  if (!existsSync(soulPath)) return;

  let soul = readFileSync(soulPath, 'utf-8');

  // Replace existing wallet section or append
  const walletStart = soul.indexOf('## Wallet Personality');
  if (walletStart !== -1) {
    // Find the next ## heading or end of file
    const nextSection = soul.indexOf('\n## ', walletStart + 1);
    if (nextSection !== -1) {
      soul = soul.slice(0, walletStart) + soulPatch + '\n' + soul.slice(nextSection);
    } else {
      soul = soul.slice(0, walletStart) + soulPatch;
    }
  } else {
    soul += '\n\n' + soulPatch;
  }

  writeFileSync(soulPath, soul);
}
