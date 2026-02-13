/**
 * Skill Installer
 * Installs the wallet skill into an agent workspace
 */

import chalk from 'chalk';
import { existsSync, mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { findOpenClawWorkspace } from './config.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SKILL_SOURCE = join(__dirname, '..', 'skills', 'wallet');

export async function installSkill(workspacePath, agentName) {
  // Find target workspace
  let target = workspacePath;

  if (agentName) {
    const found = findOpenClawWorkspace(agentName);
    if (found) {
      target = found;
    } else {
      console.log(chalk.yellow(`\n  ⚠ No workspace found for "${agentName}"`));
      console.log(chalk.dim('    Using current directory: ' + workspacePath));
    }
  }

  // Determine skill install path
  const skillDir = join(target, 'skills', 'wallet');

  if (!existsSync(join(target, 'skills'))) {
    mkdirSync(join(target, 'skills'), { recursive: true });
  }

  if (!existsSync(skillDir)) {
    mkdirSync(skillDir, { recursive: true });
  }

  // Copy SKILL.md
  const skillSrc = join(SKILL_SOURCE, 'SKILL.md');
  const skillDst = join(skillDir, 'SKILL.md');

  if (existsSync(skillSrc)) {
    copyFileSync(skillSrc, skillDst);
    console.log(chalk.green(`\n  ✓ Installed wallet skill to ${skillDir}/SKILL.md`));
  } else {
    // Generate it inline if source not found
    generateSkillFile(skillDst);
    console.log(chalk.green(`\n  ✓ Generated wallet skill at ${skillDir}/SKILL.md`));
  }

  // Copy helper scripts
  const helpersSrc = join(SKILL_SOURCE, 'helpers.sh');
  if (existsSync(helpersSrc)) {
    copyFileSync(helpersSrc, join(skillDir, 'helpers.sh'));
  }

  console.log(chalk.dim('\n  The wallet skill is now available to your agent.'));
  console.log(chalk.dim('  Your agent can use commands like:'));
  console.log(chalk.dim('    • "Check my wallet balance"'));
  console.log(chalk.dim('    • "Send 5 USDC to vitalik.eth"'));
  console.log(chalk.dim('    • "Show my transaction history"'));
  console.log(chalk.dim('    • "Trade 10 USDC for ETH"'));
  console.log('');
}

function generateSkillFile(path) {
  const content = readFileSync(
    join(__dirname, '..', 'skills', 'wallet', 'SKILL.md'),
    'utf-8'
  ).toString();
  writeFileSync(path, content);
}
