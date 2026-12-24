const factory = {
  'binance': require('./binance'),
  'poloniex': require('./poloniex'),
  'gateio': require('./gateio'),
  'bybit': require('./bybit'),
  'max': require('./max'),
  'bitopro': require('./bitopro'),
  'tron': require('./tron'),
  'ethereum': require('./ethereum'),
  'bitcoin': require('./bitcoin'),
  'bitcoincash': require('./bitcoincash'),
  'ibkr': require('./ibkr'),
  'firstrade': require('./firstrade'),
};

function sanitizeErrorText(text) {
  if (!text) return '';
  let cleaned = String(text)
    .replace(/\s+/g, ' ')
    .trim();
  // Strip query strings from URLs (e.g. IBKR ?t=TOKEN&q=QUERY_ID or API keys)
  cleaned = cleaned.replace(/(https?:\/\/[^\s?'"]+)\?[^\s'"]+/gi, '$1?***');
  // Redact common credential key=value patterns
  cleaned = cleaned.replace(
    /\b(token|api[_-]?key|api[_-]?secret|secret|password|passphrase|signature|access[_-]?key)\s*[:=]\s*[^\s,&'"]+/gi,
    '$1=***',
  );
  if (cleaned.length > 160) {
    cleaned = `${cleaned.slice(0, 157)}...`;
  }
  return cleaned;
}

function extractErrorMessage(err) {
  if (!err) return 'Unknown error';
  const parts = [];

  if (err.response) {
    if (err.response.status) {
      parts.push(`HTTP ${err.response.status}`);
    }
    const data = err.response.data;
    if (data && typeof data === 'object') {
      const apiMsg = data.msg || data.message || data.retMsg || data.error || data.error_description;
      if (apiMsg && typeof apiMsg === 'string') {
        parts.push(apiMsg);
      }
    } else if (typeof data === 'string' && !/^\s*</.test(data)) {
      parts.push(data);
    }
  } else if (err.body && typeof err.body === 'string') {
    // node-binance-api may reject with { statusCode, body }
    if (err.statusCode) {
      parts.push(`HTTP ${err.statusCode}`);
    }
    try {
      const parsed = JSON.parse(err.body);
      if (parsed && (parsed.msg || parsed.message)) {
        parts.push(parsed.msg || parsed.message);
      }
    } catch (parseErr) {
      if (!/^\s*</.test(err.body)) {
        parts.push(err.body);
      }
    }
  }

  if (parts.length === 0) {
    if (typeof err === 'string') {
      parts.push(err);
    } else if (err.message) {
      parts.push(err.message);
    } else if (err.code) {
      parts.push(String(err.code));
    } else {
      parts.push('Unknown error');
    }
  }

  return sanitizeErrorText(parts.join(': ')) || 'Unknown error';
}

/**
 * Return fetch result and balances of a wallet
 * @param {string} wallet Wallet type (binance, bybit, ibkr, ...)
 * @param {Object} credentials Credentials of the wallet
 * @returns {Promise<{ ok: boolean, balances: Array, error: string|null }>}
 */
async function UniversalWalletFetcher(wallet, credentials) {
  if (!factory[wallet]) {
    const message = `${wallet} is not supported`;
    console.error(message);
    return {
      ok: false,
      balances: [],
      error: message,
    };
  }
  try {
    const balances = await factory[wallet](credentials);
    if (!Array.isArray(balances)) {
      throw new Error(`Invalid balance response for ${wallet}`);
    }
    return {
      ok: true,
      balances,
      error: null,
    };
  } catch (err) {
    console.log(`>>>>> ${wallet} ${credentials.id} encounter error. <<<<<`);
    console.log(extractErrorMessage(err));
    return {
      ok: false,
      balances: [],
      error: extractErrorMessage(err),
    };
  }
}

module.exports = {
  UniversalWalletFetcher,
  WALLETS: Object.keys(factory),
  extractErrorMessage,
  sanitizeErrorText,
};
