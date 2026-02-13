/**
 * Coinbase AWAL Provider
 * Wraps the npx awal CLI for Pinch wallet operations
 */

import { WalletProvider, registerProvider } from './base.js';
import { execAwal, checkAwalInstalled } from '../awal.js';

export class CoinbaseProvider extends WalletProvider {
  constructor(config = {}) {
    super('coinbase', config);
    this.network = config.network || 'base';
  }

  async isAvailable() {
    return checkAwalInstalled();
  }

  async getStatus() {
    const result = execAwal('status');
    if (!result.ok) {
      return { authenticated: false, error: result.error };
    }
    return {
      authenticated: result.data?.authenticated || false,
      address: result.data?.address || null,
      email: result.data?.email || null,
    };
  }

  async authenticate({ email }) {
    const loginResult = execAwal(`auth login ${email}`);
    if (!loginResult.ok) {
      return { ok: false, error: loginResult.error };
    }
    return {
      ok: true,
      flowId: loginResult.data?.flowId,
      message: `Verification code sent to ${email}`,
    };
  }

  async verifyAuth({ flowId, code }) {
    const result = execAwal(`auth verify ${flowId} ${code}`);
    return {
      ok: result.ok,
      error: result.error,
      data: result.data,
    };
  }

  async getBalance(opts = {}) {
    const chain = this.network === 'base-sepolia' ? '--chain base-sepolia' : '';
    const result = execAwal(`balance ${chain}`);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }
    return {
      ok: true,
      balance: result.data?.balance || result.raw,
      currency: 'USDC',
      network: this.network,
    };
  }

  async send({ to, amount, currency = 'USDC' }) {
    const chain = this.network === 'base-sepolia' ? '--chain base-sepolia' : '';
    const result = execAwal(`send ${amount} ${to} ${chain}`);
    return {
      ok: result.ok,
      txHash: result.data?.txHash,
      error: result.error,
    };
  }

  async trade({ amount, fromToken, toToken }) {
    if (this.network === 'base-sepolia') {
      return { ok: false, error: 'Trading only available on Base mainnet' };
    }
    const result = execAwal(`trade ${amount} ${fromToken} ${toToken}`);
    return {
      ok: result.ok,
      txHash: result.data?.txHash,
      error: result.error,
    };
  }

  async fund(amount) {
    const result = execAwal(`fund ${amount}`);
    return {
      ok: result.ok,
      txHash: result.data?.txHash,
      error: result.error,
    };
  }

  getSupportedNetworks() {
    return ['base', 'base-sepolia'];
  }

  getSupportedTokens() {
    return ['USDC', 'ETH', 'WETH', 'cbBTC'];
  }
}

// Auto-register
registerProvider('coinbase', CoinbaseProvider);

export default CoinbaseProvider;
