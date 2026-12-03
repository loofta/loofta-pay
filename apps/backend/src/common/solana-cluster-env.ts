import { ConfigService } from '@nestjs/config';

/**
 * Mainnet RPC: SOLANA_RPC_URL, else Helius from HELIUS_API_KEY, else public RPC as last resort.
 * Single source of truth for backend mainnet Connections. A devnet/testnet/localhost
 * SOLANA_RPC_URL is ignored here so it can never be used for mainnet.
 */
export function getMainnetSolanaRpcUrl(configService: ConfigService): string {
  const url = (configService.get<string>('SOLANA_RPC_URL') || process.env.SOLANA_RPC_URL || '').trim();
  if (url && !/devnet|testnet|localhost|127\.0\.0\.1/i.test(url)) return url;
  const helius = configService.get<string>('HELIUS_API_KEY') || process.env.HELIUS_API_KEY;
  if (helius) return `https://mainnet.helius-rpc.com/?api-key=${helius}`;
  return 'https://api.mainnet-beta.solana.com';
}

/** Devnet RPC: HELIUS_API_KEY devnet endpoint if set, else the public devnet RPC (fine for the
 *  low-volume, no-real-money paths that use this — Nest's devnet-demo deposit only). */
export function getDevnetSolanaRpcUrl(configService: ConfigService): string {
  const helius = configService.get<string>('HELIUS_API_KEY') || process.env.HELIUS_API_KEY;
  if (helius) return `https://devnet.helius-rpc.com/?api-key=${helius}`;
  return 'https://api.devnet.solana.com';
}

/**
 * True when backend env targets Solana devnet or testnet (non-mainnet).
 * Matches frontend NEXT_PUBLIC_SOLANA_CLUSTER / SOLANA_RPC_URL heuristics.
 */
export function isSolanaDevnetFromConfig(configService: ConfigService): boolean {
  const cluster =
    configService.get<string>('SOLANA_CLUSTER')?.trim() ||
    configService.get<string>('NEXT_PUBLIC_SOLANA_CLUSTER')?.trim();
  if (cluster === 'devnet' || cluster === 'testnet') return true;
  if (cluster === 'mainnet-beta') return false;
  const rpc = (configService.get<string>('SOLANA_RPC_URL') || '').toLowerCase();
  if (rpc.includes('devnet') || rpc.includes('testnet')) return true;
  return false;
}

export function isSolanaLocalhostFromConfig(configService: ConfigService): boolean {
  const cluster =
    configService.get<string>('SOLANA_CLUSTER')?.trim() ||
    configService.get<string>('NEXT_PUBLIC_SOLANA_CLUSTER')?.trim();
  if (cluster === 'localnet' || cluster === 'localhost') return true;
  const rpc = (configService.get<string>('SOLANA_RPC_URL') || '').toLowerCase();
  return rpc.includes('localhost') || rpc.includes('127.0.0.1');
}
