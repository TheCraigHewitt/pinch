/**
 * Config management for Pinch
 * Stores wallet configs in ~/.pinch/wallets/<agent>/
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, appendFileSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

const PINCH_DIR = join(homedir(), '.pinch');
const WALLETS_DIR = join(PINCH_DIR, 'wallets');

export function ensureDir(dir) {
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
}

export function getAgentWalletDir(agentName) {
  const dir = join(WALLETS_DIR, agentName);
  ensureDir(dir);
  return dir;
}

export function getWalletConfigPath(agentName) {
  return join(getAgentWalletDir(agentName), 'wallet.json');
}

export function getPolicyPath(agentName) {
  return join(getAgentWalletDir(agentName), 'policy.json');
}

export function getHistoryPath(agentName) {
  return join(getAgentWalletDir(agentName), 'history.jsonl');
}

export function getSoulPatchPath(agentName) {
  return join(getAgentWalletDir(agentName), 'SOUL_WALLET.md');
}

/**
 * Read a JSON config file, returning null if it doesn't exist
 */
export function readConfig(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf-8'));
  } catch {
    return null;
  }
}

/**
 * Write a JSON config file
 */
export function writeConfig(path, data) {
  ensureDir(join(path, '..'));
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
}

export function appendJsonlSync(path, data) {
  const line = JSON.stringify({ ...data, _ts: new Date().toISOString() }) + '\n';
  if (!existsSync(path)) {
    writeFileSync(path, line);
  } else {
    appendFileSync(path, line);
  }
}

/**
 * Read all lines from a JSONL file
 */
export function readJsonl(path) {
  if (!existsSync(path)) return [];
  const content = readFileSync(path, 'utf-8').trim();
  if (!content) return [];
  return content.split('\n').map(line => {
    try { return JSON.parse(line); }
    catch { return null; }
  }).filter(Boolean);
}

/**
 * List all agent wallets
 */
export function listAgentWallets() {
  ensureDir(WALLETS_DIR);
  const agents = readdirSync(WALLETS_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => d.name);

  return agents.map(name => {
    const config = readConfig(getWalletConfigPath(name));
    const policy = readConfig(getPolicyPath(name));
    return { agentName: name, config, policy };
  }).filter(a => a.config);
}

/**
 * Find the OpenClaw workspace for an agent
 * Checks common locations
 */
export function findOpenClawWorkspace(agentName) {
  const candidates = [
    join(homedir(), '.openclaw', 'agents', agentName),
    join(homedir(), '.openclaw', 'workspaces', agentName),
    join(process.cwd(), '.openclaw'),
    process.cwd(),
  ];

  for (const dir of candidates) {
    if (existsSync(dir)) {
      // Check if it has OpenClaw files
      const hasOpenClaw = existsSync(join(dir, 'SOUL.md')) ||
                          existsSync(join(dir, 'AGENTS.md')) ||
                          existsSync(join(dir, 'IDENTITY.md'));
      if (hasOpenClaw) return dir;
    }
  }
  return null;
}
