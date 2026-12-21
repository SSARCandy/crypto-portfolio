// Single source of truth for backend wallet classification.
// Cloud-eligible wallets can be managed by users in Firestore wallets/{uid}.
const CLOUD_WALLETS = [
  'binance',
  'poloniex',
  'gateio',
  'bybit',
  'max',
  'bitopro',
  'tron',
  'ethereum',
  'bitcoin',
  'bitcoincash',
  'ibkr',
];

// Wallet types kept strictly in local config/config.json (never loaded from Firestore).
const LOCAL_ONLY_WALLETS = ['firstrade'];

module.exports = {
  CLOUD_WALLETS,
  LOCAL_ONLY_WALLETS,
};
