const _ = require('lodash');

const STOCK_WALLETS = ['firstrade', 'ibkr'];

function positiveNumber(val) {
  return typeof val === 'number' && Number.isFinite(val) && val > 0 ? val : 0;
}

function reconcileAccountData({
  prevSnapshot = null,
  walletOutcomesByType = {},
  positionOutcomes = [],
  now = Date.now(),
}) {
  const prevData = Array.isArray(prevSnapshot && prevSnapshot.data)
    ? prevSnapshot.data
    : [];

  const prevBalancesByWallet = {};
  for (const item of prevData) {
    if (!item || !item.wallet || item.asset === 'APP_ERROR') continue;
    if (!prevBalancesByWallet[item.wallet]) {
      prevBalancesByWallet[item.wallet] = [];
    }
    prevBalancesByWallet[item.wallet].push(item);
  }

  const prevUpdatedAtMap = (
    prevSnapshot &&
    prevSnapshot.wallet_updated_at &&
    typeof prevSnapshot.wallet_updated_at === 'object'
  )
    ? prevSnapshot.wallet_updated_at
    : {};
  const prevDocTime = (prevSnapshot && typeof prevSnapshot.time === 'number')
    ? prevSnapshot.time
    : null;

  const data = [];
  const walletUpdatedAt = {};
  const walletErrors = {};
  const freshStockPrices = {};
  const cachedStockPrices = {};
  let succeededWalletCount = 0;
  let failedWalletCount = 0;

  for (const [walletType, outcomes] of Object.entries(walletOutcomesByType)) {
    const outcomeList = Array.isArray(outcomes) ? outcomes : [];
    const failedOutcomes = outcomeList.filter(o => !o || !o.ok);

    if (failedOutcomes.length === 0) {
      const freshBalances = [];
      for (const outcome of outcomeList) {
        if (Array.isArray(outcome.balances)) {
          freshBalances.push(...outcome.balances);
        }
      }
      data.push(...freshBalances);
      if (STOCK_WALLETS.includes(walletType)) {
        for (const item of freshBalances) {
          const p = positiveNumber(item && item.price);
          if (item && item.asset && p > 0) {
            freshStockPrices[item.asset] = p;
          }
        }
      }
      walletUpdatedAt[walletType] = now;
      succeededWalletCount += 1;
    } else {
      const cachedBalances = prevBalancesByWallet[walletType] || [];
      const usingCachedData = cachedBalances.length > 0;

      if (usingCachedData) {
        data.push(...cachedBalances);
        if (STOCK_WALLETS.includes(walletType)) {
          for (const item of cachedBalances) {
            const p = positiveNumber(item && item.price);
            if (item && item.asset && p > 0) {
              cachedStockPrices[item.asset] = p;
            }
          }
        }
      }

      let lastSuccessAt = null;
      if (typeof prevUpdatedAtMap[walletType] === 'number') {
        lastSuccessAt = prevUpdatedAtMap[walletType];
      } else if (usingCachedData && prevDocTime !== null) {
        lastSuccessAt = prevDocTime;
      }

      if (lastSuccessAt !== null) {
        walletUpdatedAt[walletType] = lastSuccessAt;
      }

      const message = _.uniq(
        failedOutcomes.map(o => (o && o.error) || '').filter(Boolean),
      ).join('; ') || 'Sync failed';

      walletErrors[walletType] = {
        wallet: walletType,
        message,
        failed_at: now,
        last_success_at: lastSuccessAt,
        using_cached_data: usingCachedData,
      };
      failedWalletCount += 1;
    }
  }

  let positions = [];
  if (Array.isArray(positionOutcomes) && positionOutcomes.length > 0) {
    if (positionOutcomes.every(o => o && o.ok)) {
      for (const outcome of positionOutcomes) {
        if (Array.isArray(outcome.positions)) {
          positions.push(...outcome.positions);
        }
      }
    } else {
      positions = Array.isArray(prevSnapshot && prevSnapshot.positions)
        ? prevSnapshot.positions
        : [];
    }
  }

  const shouldWriteNav = succeededWalletCount > 0 || data.length > 0;
  const stockPrices = { ...cachedStockPrices, ...freshStockPrices };

  return {
    data,
    positions,
    walletUpdatedAt,
    walletErrors,
    stockPrices,
    freshStockPrices,
    cachedStockPrices,
    shouldWriteNav,
    succeededWalletCount,
    failedWalletCount,
  };
}

function buildPriceMap({
  assets = [],
  stockPrices = {},
  tokenPrices = {},
  sp500 = null,
  taiex = null,
  overwrite = {},
  fallbackPrices = {},
}) {
  const priceMap = {};

  for (const k of assets) {
    const stockPrice = positiveNumber(stockPrices[k]);
    if (stockPrice > 0) {
      priceMap[k] = stockPrice;
      continue;
    }
    const overwritePrice = positiveNumber(overwrite[k]);
    if (overwritePrice > 0) {
      priceMap[k] = overwritePrice;
      continue;
    }
    const fetchedPrice = positiveNumber(tokenPrices[k]);
    if (fetchedPrice > 0) {
      priceMap[k] = fetchedPrice;
      continue;
    }
    const cachedPrice = positiveNumber(fallbackPrices[k]);
    if (cachedPrice > 0) {
      priceMap[k] = cachedPrice;
      continue;
    }
    priceMap[k] = k === 'USDT' ? 1 : 0;
  }

  priceMap.BTC = positiveNumber(tokenPrices.BTC) || positiveNumber(fallbackPrices.BTC) || 0;

  const sp500Val = positiveNumber(sp500) || positiveNumber(fallbackPrices.SP500);
  if (sp500Val > 0) {
    priceMap.SP500 = sp500Val;
  }
  const taiexVal = positiveNumber(taiex) || positiveNumber(fallbackPrices.TAIEX);
  if (taiexVal > 0) {
    priceMap.TAIEX = taiexVal;
  }

  return priceMap;
}

const HOLDING_HISTORY_MIN_USD = 10;

function buildHoldingSnapshot(data = [], priceMap = null, minValueUsd = 0) {
  const totals = {};
  if (!Array.isArray(data)) return totals;

  for (const item of data) {
    if (!item || !item.asset || item.asset === 'APP_ERROR') continue;
    const size = positiveNumber(item.size);
    if (size <= 0) continue;
    totals[item.asset] = (totals[item.asset] || 0) + size;
  }

  if (!priceMap || minValueUsd <= 0) {
    return totals;
  }

  const filtered = {};
  for (const [asset, size] of Object.entries(totals)) {
    const unitPrice = positiveNumber(priceMap[asset]);
    if (size * unitPrice < minValueUsd) continue;
    filtered[asset] = size;
  }
  return filtered;
}

function shouldWriteHoldingSnapshot(
  prevSnapshot,
  nextHoldingSnapshot,
  today,
  priceMap = null,
  minValueUsd = 0,
) {
  if (!nextHoldingSnapshot || Object.keys(nextHoldingSnapshot).length === 0) {
    return false;
  }
  if (!prevSnapshot || prevSnapshot.last_history_date !== today) {
    return true;
  }
  if (minValueUsd > 0 && prevSnapshot.history_min_usd !== minValueUsd) {
    return true;
  }
  const prevHoldingSnapshot = buildHoldingSnapshot(prevSnapshot.data, priceMap, minValueUsd);
  return !_.isEqual(prevHoldingSnapshot, nextHoldingSnapshot);
}

module.exports = {
  STOCK_WALLETS,
  HOLDING_HISTORY_MIN_USD,
  reconcileAccountData,
  buildPriceMap,
  buildHoldingSnapshot,
  shouldWriteHoldingSnapshot,
};
