const _ = require('lodash');
const axios = require('axios').default;
const config = require('./config/config.json');
const Binance = require('binance-api-node').default;
const { UniversalWalletFetcher, WALLETS } = require('./WalletFetcher');
const { getAdminFirestore } = require('./lib/firebaseAdmin');
const { LOCAL_ONLY_WALLETS } = require('./lib/walletConstants');

const database = getAdminFirestore();

const overwrite = {
  TWD: 0.032,
  USD: 1,
};

const COIN2ID = {
  MAX: 5067,
};

const BENCHMARK_SYMBOLS = ['BTC', 'SP500', 'TAIEX'];

async function fetchYahooIndex(symbol) {
  try {
    const res = await axios.get(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=1d`);
    return res.data.chart.result[0].meta.regularMarketPrice;
  } catch (e) {
    console.error('Failed to fetch', symbol, e.message);
    return null;
  }
}

async function fetchTokenPrice(tokens) {
  const keys = config.coinmarketcap.cmc_api_keys;
  const key = keys[new Date().getHours() % keys.length];
  // Ensure BTC is fetched even if not in portfolio
  const fetch_tokens = _.union(tokens, ['BTC']);
  const batch_list = fetch_tokens.filter(x => !~x.indexOf('_') && !~x.indexOf(' ')).join(',');
  const query = `CMC_PRO_API_KEY=${key}&aux=cmc_rank&symbol=${batch_list}`;
  const res = await axios.get(`https://pro-api.coinmarketcap.com/v2/cryptocurrency/quotes/latest?${query}`);
  const data = res.data.data;
  const results = Object.keys(data).map(k => {
    return [
      k,
      data[k].length > 0
        ? (COIN2ID[k]
          ? data[k].filter(x => x.id === COIN2ID[k])
          : data[k]
        )[0].quote.USD.price || 0
        : 0,
    ];
  });
  return Object.fromEntries(results);
}

async function constructPriceMap(assets, stock_prices) {
  const price_map = {};
  const [prices, sp500, taiex] = await Promise.all([
    fetchTokenPrice(assets),
    fetchYahooIndex('^GSPC'),
    fetchYahooIndex('^TWII'),
  ]);

  assets.forEach(k => {
    price_map[k] = 0;
    if (stock_prices[k]) {
      price_map[k] = stock_prices[k];
      return;
    }
    if (k === 'USDT') {
      price_map[k] = 1;
    }
    price_map[k] = overwrite[k] || prices[k] || 0;
  });
  // Add baseline assets
  price_map['BTC'] = prices['BTC'] || 0;
  if (sp500) price_map['SP500'] = sp500;
  if (taiex) price_map['TAIEX'] = taiex;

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

async function runWalletTask({ type, cnf, source }, results, positions, stock_prices) {
  if (!results[cnf.id]) {
    results[cnf.id] = [];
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
        return info
          .filter(x => +(x.positionAmt) !== 0)
          .map(({ symbol, positionAmt, unRealizedProfit, markPrice, notional }) => ({
            symbol,
            notional: +notional,
            markPrice: +markPrice,
            positionAmt: +positionAmt,
            unRealizedProfit: +unRealizedProfit,
          }));
      } catch (err) {
        console.error(`Failed to fetch Binance futures positions for ${cnf.id}:`, err.message);
        return [];
      }
    })()
    : Promise.resolve(null);

  const [balances, binancePositions] = await Promise.all([
    UniversalWalletFetcher(type, cnf),
    fetchPositions,
  ]);

  results[cnf.id].push(...balances);
  if (['firstrade', 'ibkr'].includes(type)) {
    for (const { asset, price } of balances) {
      stock_prices[asset] = price;
    }
  }
  if (binancePositions) {
    if (!positions[cnf.id]) {
      positions[cnf.id] = [];
    }
    positions[cnf.id].push(...binancePositions);
  }
}

(async () => {
  const startedAt = Date.now();
  const stock_prices = {};
  const results = {};
  const positions = {};

  const walletTasks = await loadWalletTasks();

  // Run different exchanges/chains in parallel while keeping same-exchange calls sequential
  const tasksByType = _.groupBy(walletTasks, 'type');
  await Promise.all(
    Object.values(tasksByType).map(async (laneTasks) => {
      for (const task of laneTasks) {
        await runWalletTask(task, results, positions, stock_prices);
      }
    }),
  );

  const accountIds = Object.keys(results);
  let assets = [];
  for (const id of accountIds) {
    assets = _.union(assets, results[id].map(x => x.asset));
  }

  const today = (new Date()).toISOString().slice(0, 10);
  const now = Date.now();

  // Fetch prices in parallel with writing asset/{id} docs
  const [price_map] = await Promise.all([
    constructPriceMap(assets, stock_prices),
    ...accountIds.map((id) =>
      database.doc(`asset/${id}`).set({
        time: now,
        estimate_total_cost: 0,
        data: results[id],
        positions: positions[id] || [],
      }),
    ),
  ]);

  const benchmarkEntry = {};
  for (const sym of BENCHMARK_SYMBOLS) {
    if (typeof price_map[sym] === 'number' && price_map[sym] > 0) {
      benchmarkEntry[sym] = price_map[sym];
    }
  }

  // Write daily snapshot, compact benchmark summary, and all NAV docs in parallel
  const finalWrites = [
    database.doc(`price/history/snapshots/${today}`).set(price_map),
    ...accountIds.map((id) => {
      const nav = _.sum(results[id].map(a => (price_map[a.asset] || 0) * a.size));
      return database.doc(`nav/${id}`).set(
        { [today]: nav },
        { merge: true },
      );
    }),
  ];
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
