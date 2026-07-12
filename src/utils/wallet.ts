import { AppError } from '../types/responses';

const WALLET_REGEX = /^0x[a-fA-F0-9]{40}$/;

export function isValidWalletAddress(wallet: string): boolean {
  return WALLET_REGEX.test(wallet);
}

// Validate and normalize to lowercase for HyperLiquid API
export function normalizeWalletAddress(wallet: string): string {
  if (!isValidWalletAddress(wallet)) {
    throw new AppError('Invalid wallet address. Expected 0x followed by 40 hex characters.', 400);
  }
  return wallet.toLowerCase();
}
