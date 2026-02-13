/**
 * Base Provider Interface
 * All wallet providers implement this interface
 * 
 * Supported providers:
 * - coinbase (Coinbase AWAL) — available now
 * - nevermined — coming soon
 * - bankr — coming soon
 */

export class WalletProvider {
  constructor(name, config = {}) {
    this.name = name;
    this.config = config;
  }

  /** Check if provider CLI/SDK is available */
  async isAvailable() {
    throw new Error('Not implemented');
  }

  /** Get authentication status */
  async getStatus() {
    throw new Error('Not implemented');
  }

  /** Initiate authentication */
  async authenticate(credentials) {
    throw new Error('Not implemented');
  }

  /** Get wallet balance */
  async getBalance(opts = {}) {
    throw new Error('Not implemented');
  }

  /** Send payment */
  async send({ to, amount, currency = 'USDC', memo }) {
    throw new Error('Not implemented');
  }

  /** Trade tokens */
  async trade({ amount, fromToken, toToken }) {
    throw new Error('Not implemented');
  }

  /** Fund wallet */
  async fund(amount) {
    throw new Error('Not implemented');
  }

  /** Get supported networks */
  getSupportedNetworks() {
    return [];
  }

  /** Get supported tokens */
  getSupportedTokens() {
    return [];
  }
}

/**
 * Provider Registry
 */
const providers = new Map();

export function registerProvider(name, ProviderClass) {
  providers.set(name, ProviderClass);
}

export function getProvider(name) {
  const ProviderClass = providers.get(name);
  if (!ProviderClass) {
    throw new Error(`Unknown provider: ${name}. Available: ${[...providers.keys()].join(', ')}`);
  }
  return new ProviderClass();
}

export function listProviders() {
  return [...providers.keys()];
}
