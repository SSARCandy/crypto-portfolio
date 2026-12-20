const _ = require('lodash');
const axios = require('axios').default;
const config = require('./config/config.json');
const Binance = require('binance-api-node').default;
const { UniversalWalletFetcher, WALLETS, extractErrorMessage } = require('./WalletFetcher');
const { FieldPath } = require('firebase-admin/firestore');
const { getAdminFirestore } = require('./lib/firebaseAdmin');
const { LOCAL_ONLY_WALLETS } = require('./lib/walletConstants');
const {
  HOLDING_HISTORY_MIN_USD,
  reconcileAccountData,
  buildPriceMap,
  buildHoldingSnapshot,
  shouldWriteHoldingSnapshot,
} = require('./lib/syncHelpers');

const database = getAdminFirestore();

const DEFAULT_TWD_RATE = 0.032;

const overwrite = {
  USD: 1,
};

const COIN2ID = {
  MAX: 5067,
};

const BENCHMARK_SYMBOLS = ['BTC', 'SP500', 'TAIEX'];

async function fetchYahooIndex(symbol) {
  try {
    const res = await axios.get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`);
    return res.data.chart.result[0].meta.regularMarketPrice;
  } catch (e) {
    console.error('Failed to fetch', symbol, e.message);
    return null;
  }
}

async function fetchTokenPrice(tokens) {
  try {
    const keys = config.coinmarketcap.cmc_api_keys;
    const key = keys[new Date().getHours() % keys.length];
    // Ensure BTC is fetched even if not in portfolio
    const fetch_tokens = _.union(tokens, ['BTC']);
    const batch_list = fetch_tokens.filter(x => !~x.indexOf('_') && !~x.indexOf(' ')).join(',');
    const query = `CMC_PRO_API_KEY=${key}&aux=cmc_rank&symbol=${batch_list}`;
    const res = await axios.get(`https://pro-api.coinmarketcap.com/v2/cryptocurrency/quotes/latest?${query}`);
    const data = (res.data && res.data.data) || {};
    const results = Object.keys(data).map(k => {
      const candidates = COIN2ID[k]
        ? data[k].filter(x => x.id === COIN2ID[k])
        : data[k];
      const first = candidates && candidates[0];
      const price = (first && first.quote && first.quote.USD && first.quote.USD.price) || 0;
      return [k, price];
    });
    return Object.fromEntries(results);
  } catch (err) {
    console.error('Failed to fetch CoinMarketCap prices:', extractErrorMessage(err));
    return {};
  }
}

async function loadLatestPriceSnapshot() {
  try {
    const now = Date.now();
    const today = new Date(now).toISOString().slice(0, 10);
    const yesterday = new Date(now - 24 * 3600 * 1000).toISOString().slice(0, 10);
    const [todaySnap, yesterdaySnap] = await database.getAll(
      database.doc(`price/history/snapshots/${today}`),
      database.doc(`price/history/snapshots/${yesterday}`),
    );
    const merged = {};
    if (yesterdaySnap.exists) {
      Object.assign(merged, yesterdaySnap.data() || {});
    }
    if (todaySnap.exists) {
      Object.assign(merged, todaySnap.data() || {});
    }
    return merged;
  } catch (err) {
    console.error('Failed to load latest price snapshot:', extractErrorMessage(err));
    return {};
  }
}

async function constructPriceMap(assets, stock_prices, fallback_prices) {
  const [prices, sp500, taiex, usdTwd] = await Promise.all([
    fetchTokenPrice(assets),
    fetchYahooIndex('^GSPC'),
    fetchYahooIndex('^TWII'),
    fetchYahooIndex('TWD=X'),
  ]);

  const twdRate = (typeof usdTwd === 'number' && Number.isFinite(usdTwd) && usdTwd > 0)
    ? (1 / usdTwd)
    : ((fallback_prices && fallback_prices.TWD > 0) ? fallback_prices.TWD : DEFAULT_TWD_RATE);

  const price_map = buildPriceMap({
    assets,
    stockPrices: stock_prices,
    tokenPrices: prices,
    sp500,
    taiex,
    overwrite: { ...overwrite, TWD: twdRate },
    fallbackPrices: fallback_prices,
  });

  console.log(price_map);
  return price_map;
}

async function loadWalletTasks() {
  const tasks = [];
  const cloudAccountIds = new Set();

  // 1. Load cloud-managed wallets from Firestore wallets/{uid}
  const cloudSnap = await database.collection('wallets').get();
  cloudSnap.forEach((docSnap) => {
    const accountId = docSnap.id;
    cloudAccountIds.add(accountId);
    const data = docSnap.data() || {};
    const items = Array.isArray(data.wallets) ? data.wallets : [];
    for (const item of items) {
      if (!item || item.enabled === false) continue;
      if (LOCAL_ONLY_WALLETS.includes(item.type)) {
        console.warn(`Skipping local-only wallet type "${item.type}" in Firestore for ${accountId}`);
        continue;
      }
      if (!WALLETS.includes(item.type)) {
        console.warn(`Skipping unsupported cloud wallet type "${item.type}" for ${accountId}`);
        continue;
      }
      tasks.push({
        type: item.type,
        cnf: {
          ...(item.credentials || {}),
          id: accountId,
        },
        source: 'cloud',
      });
    }
  });

  // 2. Load local-only wallets (e.g. firstrade) for all accounts, plus fallback for unmigrated accounts
  for (const type of WALLETS) {
    const isLocalOnly = LOCAL_ONLY_WALLETS.includes(type);
    const entries = Array.isArray(config[type]) ? config[type] : [];
    for (const cnf of entries) {
      if (!cnf || !cnf.id) continue;
      if (!isLocalOnly && cloudAccountIds.has(cnf.id)) continue;
      tasks.push({
        type,
        cnf,
        source: isLocalOnly ? 'local-only' : 'local',
      });
    }
  }

  console.log(
    `Loaded ${tasks.length} wallet tasks (${cloudAccountIds.size} cloud account(s) from Firestore).`,
  );
  return tasks;
}

async function loadPreviousAccountSnapshots(accountIds) {
  const prevSnapshots = {};
  if (accountIds.length === 0) return prevSnapshots;

  const docRefs = accountIds.map(id => database.doc(`asset/${id}`));
  const docs = await database.getAll(...docRefs);
  for (const docSnap of docs) {
    if (!docSnap.exists) continue;
    prevSnapshots[docSnap.id] = docSnap.data() || {};
  }
  return prevSnapshots;
}

async function runWalletTask({ type, cnf, source }, walletOutcomes, positionOutcomes) {
  if (!walletOutcomes[cnf.id]) {
    walletOutcomes[cnf.id] = {};
  }
  if (!walletOutcomes[cnf.id][type]) {
    walletOutcomes[cnf.id][type] = [];
  }
  console.log(type, cnf.id, `[${source}]`);

  const fetchPositions = type === 'binance'
    ? (async () => {
      try {
        const client = Binance({
          apiKey: cnf.APIKEY,
          apiSecret: cnf.APISECRET,
        });
        const info = await client.futuresPositionRisk();
        const openPositions = info
          .filter(x => +(x.positionAmt) !== 0)
          .map(({ symbol, positionAmt, unRealizedProfit, markPrice, notional }) => ({
            symbol,
            notional: +notional,
            markPrice: +markPrice,
            positionAmt: +positionAmt,
            unRealizedProfit: +unRealizedProfit,
          }));
        return { ok: true, positions: openPositions, error: null };
      } catch (err) {
        console.error(`Failed to fetch Binance futures positions for ${cnf.id}:`, err.message);
        return { ok: false, positions: [], error: extractErrorMessage(err) };
      }
    })()
    : Promise.resolve(null);

  const [fetchResult, binancePositionsResult] = await Promise.all([
    UniversalWalletFetcher(type, cnf),
    fetchPositions,
  ]);

  walletOutcomes[cnf.id][type].push(fetchResult);
  if (binancePositionsResult) {
    if (!positionOutcomes[cnf.id]) {
      positionOutcomes[cnf.id] = [];
    }
    positionOutcomes[cnf.id].push(binancePositionsResult);
  }
}

(async () => {
  const startedAt = Date.now();
  const walletOutcomes = {};
  const positionOutcomes = {};

  const walletTasks = await loadWalletTasks();
  const accountIds = _.uniq(walletTasks.map(task => task.cnf.id));

  // Load previous snapshots and latest price snapshot in parallel with wallet fetching
  const [prevSnapshots, latestPriceSnapshot] = await Promise.all([
    loadPreviousAccountSnapshots(accountIds),
    loadLatestPriceSnapshot(),
    (async () => {
      // Run different exchanges/chains in parallel while keeping same-exchange calls sequential
      const tasksByType = _.groupBy(walletTasks, 'type');
      await Promise.all(
        Object.values(tasksByType).map(async (laneTasks) => {
          for (const task of laneTasks) {
            await runWalletTask(task, walletOutcomes, positionOutcomes);
          }
        }),
      );
    })(),
  ]);

  const today = (new Date()).toISOString().slice(0, 10);
  const now = Date.now();

  const reconciledByAccount = {};
  const fresh_stock_prices = {};
  const cached_stock_prices = {};
  let assets = [];

  for (const id of accountIds) {
    const reconciled = reconcileAccountData({
      prevSnapshot: prevSnapshots[id] || null,
      walletOutcomesByType: walletOutcomes[id] || {},
      positionOutcomes: positionOutcomes[id] || [],
      now,
    });
    reconciledByAccount[id] = reconciled;
    Object.assign(cached_stock_prices, reconciled.cachedStockPrices);
    Object.assign(fresh_stock_prices, reconciled.freshStockPrices);
    assets = _.union(assets, reconciled.data.map(x => x.asset));

    const errWallets = Object.keys(reconciled.walletErrors);
    if (errWallets.length > 0) {
      console.warn(
        `Account ${id} has ${errWallets.length} wallet error(s): ${errWallets.join(', ')} (cached balances preserved where available)`,
      );
    }
  }

  const stock_prices = { ...cached_stock_prices, ...fresh_stock_prices };

  const price_map = await constructPriceMap(assets, stock_prices, latestPriceSnapshot);

  const benchmarkEntry = {};
  for (const sym of BENCHMARK_SYMBOLS) {
    if (typeof price_map[sym] === 'number' && price_map[sym] > 0) {
      benchmarkEntry[sym] = price_map[sym];
    }
  }

  // Write daily snapshot, compact benchmark summary, asset docs, holding history, and NAV docs in parallel
  const year = today.slice(0, 4);
  const finalWrites = [];
  if (Object.keys(price_map).length > 0) {
    finalWrites.push(
      database.doc(`price/history/snapshots/${today}`).set(price_map, { merge: true }),
    );
  }
  for (const id of accountIds) {
    const { data, positions, walletUpdatedAt, walletErrors, shouldWriteNav } = reconciledByAccount[id];
    const prevSnap = prevSnapshots[id] || null;
    const holdingSnapshot = buildHoldingSnapshot(data, price_map, HOLDING_HISTORY_MIN_USD);
    const needHistoryWrite = shouldWriteNav
      && shouldWriteHoldingSnapshot(prevSnap, holdingSnapshot, today, price_map, HOLDING_HISTORY_MIN_USD);

    finalWrites.push((async () => {
      let lastHistoryDate = (prevSnap && prevSnap.last_history_date) || null;
      let historyMinUsd = (prevSnap && prevSnap.history_min_usd) || null;

      if (needHistoryWrite) {
        await database.doc(`asset/${id}/history/${year}`).set(
          { [today]: holdingSnapshot },
          { mergeFields: [new FieldPath(today)] },
        );
        lastHistoryDate = today;
        historyMinUsd = HOLDING_HISTORY_MIN_USD;
      }

      await database.doc(`asset/${id}`).set({
        time: now,
        estimate_total_cost: 0,
        data,
        positions,
        wallet_updated_at: walletUpdatedAt,
        wallet_errors: walletErrors,
        last_history_date: lastHistoryDate,
        history_min_usd: historyMinUsd,
      });
    })());

    if (!shouldWriteNav) {
      console.warn(`Skipping NAV write for ${id} (all wallets failed with no cached data).`);
      continue;
    }
    const nav = _.sum(data.map(a => (price_map[a.asset] || 0) * a.size));
    finalWrites.push(
      database.doc(`nav/${id}`).set(
        { [today]: nav },
        { merge: true },
      ),
    );
  }
  if (Object.keys(benchmarkEntry).length > 0) {
    finalWrites.push(
      database.doc('price/benchmarks').set(
        { [today]: benchmarkEntry },
        { merge: true },
      ),
    );
  }

  await Promise.all(finalWrites);
  console.log(`Sync completed in ${((Date.now() - startedAt) / 1000).toFixed(2)}s`);
  process.exit(0);
})();
