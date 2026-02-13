/**
 * Interactive Setup Wizard
 * Guides user through full wallet + policy setup
 */

import chalk from 'chalk';
import inquirer from 'inquirer';
import { createWallet } from './wallet.js';
import { setPolicy } from './policy.js';

export async function runInteractiveSetup(agentName) {
  console.log(chalk.bold(`\n  🦞 Pinch Setup\n`));
  console.log(chalk.dim('  Let\'s set up an agentic wallet for your agent.\n'));

  // Step 1: Provider selection
  const { provider } = await inquirer.prompt([
    {
      type: 'list',
      name: 'provider',
      message: 'Which wallet provider?',
      choices: [
        { name: 'Coinbase AWAL (recommended)', value: 'coinbase' },
        { name: 'Nevermined (coming soon)', value: 'nevermined', disabled: true },
        { name: 'Bankr (coming soon)', value: 'bankr', disabled: true },
      ],
    },
  ]);

  // Step 2: Network
  const { useTestnet } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'useTestnet',
      message: 'Start with testnet (Base Sepolia)? Recommended for first setup.',
      default: true,
    },
  ]);

  // Step 3: Spending policy
  console.log(chalk.bold('\n  Spending Policy\n'));
  console.log(chalk.dim('  Define guardrails for how this agent can spend.\n'));

  const policy = await inquirer.prompt([
    {
      type: 'number',
      name: 'sessionLimit',
      message: 'Max spend per session (USDC):',
      default: 100,
    },
    {
      type: 'number',
      name: 'txLimit',
      message: 'Max per transaction (USDC):',
      default: 50,
    },
    {
      type: 'number',
      name: 'dailyLimit',
      message: 'Max daily spend (USDC):',
      default: 300,
    },
    {
      type: 'number',
      name: 'requireApprovalAbove',
      message: 'Require your approval above (USDC):',
      default: 50,
    },
    {
      type: 'confirm',
      name: 'allowTrades',
      message: 'Allow token trading?',
      default: true,
    },
    {
      type: 'confirm',
      name: 'allowSends',
      message: 'Allow sending USDC to other addresses?',
      default: true,
    },
  ]);

  // Step 4: Agent personality
  console.log(chalk.bold('\n  Agent Spending Personality\n'));
  console.log(chalk.dim('  How should this agent approach spending?\n'));

  const { personality } = await inquirer.prompt([
    {
      type: 'list',
      name: 'personality',
      message: 'Spending personality:',
      choices: [
        { name: '🔒 Conservative — Only spend when explicitly told to', value: 'conservative' },
        { name: '⚖️  Balanced — Spend within limits for clear value', value: 'balanced' },
        { name: '🚀 Autonomous — Spend freely within limits to get things done', value: 'autonomous' },
      ],
    },
  ]);

  // Adjust policy based on personality
  if (personality === 'conservative') {
    policy.requireApprovalAbove = Math.min(policy.requireApprovalAbove, policy.txLimit * 0.25);
  } else if (personality === 'autonomous') {
    policy.requireApprovalAbove = policy.sessionLimit;
  }

  // Step 5: Confirmation
  console.log(chalk.bold('\n  Summary\n'));
  console.log(`  Agent:           ${chalk.cyan(agentName)}`);
  console.log(`  Provider:        ${provider}`);
  console.log(`  Network:         ${useTestnet ? 'base-sepolia (testnet)' : 'base (mainnet)'}`);
  console.log(`  Session limit:   ${policy.sessionLimit} USDC`);
  console.log(`  Per-tx limit:    ${policy.txLimit} USDC`);
  console.log(`  Daily limit:     ${policy.dailyLimit} USDC`);
  console.log(`  Approval above:  ${policy.requireApprovalAbove} USDC`);
  console.log(`  Personality:     ${personality}`);
  console.log(`  Trading:         ${policy.allowTrades ? 'yes' : 'no'}`);
  console.log(`  Sending:         ${policy.allowSends ? 'yes' : 'no'}`);

  const { confirm } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'confirm',
      message: 'Create wallet with these settings?',
      default: true,
    },
  ]);

  if (!confirm) {
    console.log(chalk.dim('\n  Setup cancelled.'));
    return;
  }

  // Create wallet
  await createWallet({
    agentName,
    provider,
    sessionLimit: policy.sessionLimit,
    network: useTestnet ? 'base-sepolia' : 'base',
  });

  // Apply policy
  await setPolicy(agentName, {
    ...policy,
  });

  console.log(chalk.green(chalk.bold('\n  ✓ Setup complete!\n')));
  console.log(chalk.dim('  Your agent now has a wallet. Next steps:'));
  console.log(chalk.dim(`  1. Authenticate: npx awal auth login ${agentName}@yourdomain.com`));
  console.log(chalk.dim(`  2. Fund:         pinch fund --agent ${agentName} --amount 10`));
  console.log(chalk.dim(`  3. Test:         pinch send --agent ${agentName} --to vitalik.eth --amount 1`));
  console.log(chalk.dim(`  4. Check:        pinch history --agent ${agentName}`));
  console.log('');
}
