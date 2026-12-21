const WALLET_SCHEMAS = {
  binance: {
    name: "Binance",
    category: "exchange",
    fields: [
      { key: "APIKEY", label: "API Key", secret: false, required: true },
      { key: "APISECRET", label: "API Secret", secret: true, required: true },
    ],
  },
  bybit: {
    name: "Bybit",
    category: "exchange",
    fields: [
      { key: "APIKEY", label: "API Key", secret: false, required: true },
      { key: "APISECRET", label: "API Secret", secret: true, required: true },
    ],
  },
  max: {
    name: "MAX Exchange",
    category: "exchange",
    fields: [
      { key: "APIKEY", label: "API Key", secret: false, required: true },
      { key: "APISECRET", label: "API Secret", secret: true, required: true },
    ],
  },
  bitopro: {
    name: "BitoPro",
    category: "exchange",
    fields: [
      { key: "APIKEY", label: "API Key", secret: false, required: true },
      { key: "APISECRET", label: "API Secret", secret: true, required: true },
      { key: "email", label: "Account Email (optional)", secret: false, required: false },
    ],
  },
  gateio: {
    name: "Gate.io",
    category: "exchange",
    fields: [
      { key: "APIKEY", label: "API Key", secret: false, required: true },
      { key: "APISECRET", label: "API Secret", secret: true, required: true },
    ],
  },
  poloniex: {
    name: "Poloniex",
    category: "exchange",
    fields: [
      { key: "APIKEY", label: "API Key", secret: false, required: true },
      { key: "APISECRET", label: "API Secret", secret: true, required: true },
    ],
  },
  ethereum: {
    name: "Ethereum",
    category: "onchain",
    fields: [
      { key: "address", label: "Wallet Address", secret: false, required: true },
    ],
  },
  bitcoin: {
    name: "Bitcoin",
    category: "onchain",
    fields: [
      { key: "address", label: "Wallet Address", secret: false, required: true },
    ],
  },
  bitcoincash: {
    name: "Bitcoin Cash",
    category: "onchain",
    fields: [
      { key: "address", label: "Wallet Address", secret: false, required: true },
    ],
  },
  tron: {
    name: "TRON",
    category: "onchain",
    fields: [
      { key: "address", label: "Wallet Address", secret: false, required: true },
    ],
  },
  ibkr: {
    name: "Interactive Brokers (IBKR)",
    category: "broker",
    fields: [
      { key: "token", label: "Flex Web Service Token", secret: true, required: true },
      { key: "queryId", label: "Flex Query ID", secret: false, required: true },
    ],
  },
};

const WALLET_TYPE_LIST = Object.keys(WALLET_SCHEMAS);

function maskValue(value, isSecret) {
  const str = String(value || "");
  if (!str) return "";
  if (isSecret) return "••••••••";
  if (str.length <= 10) return str;
  return `${str.slice(0, 6)}...${str.slice(-4)}`;
}

function generateWalletId() {
  const rand = Math.random().toString(36).slice(2, 8);
  return `w_${Date.now()}_${rand}`;
}

export {
  WALLET_SCHEMAS,
  WALLET_TYPE_LIST,
  maskValue,
  generateWalletId,
};
