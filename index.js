const _ = require('lodash');
const axios = require('axios').default;
const config = require('./config/config.json');
const Binance = require('binance-api-node').default;
const { UniversalWalletFetcher, WALLETS } = require('./WalletFetcher');
const { getAdminFirestore } = require('./lib/firebaseAdmin');

const database = getAdminFirestore();

const overwrite = {
  TWD: 0.032,
  USD: 1,
};

const COIN2ID = {
  MAX: 5067,
};

// Wallet types kept strictly in local config/config.json (never loaded from Firestore)
const LOCAL_ONLY_WALLETS = ['firstrade'];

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
  const prices = await fetchTokenPrice(assets);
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
  const sp500 = await fetchYahooIndex('^GSPC');
  if (sp500) price_map['SP500'] = sp500;
  const taiex = await fetchYahooIndex('^TWII');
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

(async () => {
  const stock_prices = {};
  const results = {};
  const positions = {};

  const walletTasks = await loadWalletTasks();

  for (const { type, cnf, source } of walletTasks) {
    if (!results[cnf.id]) {
      results[cnf.id] = [];
    }
    console.log(type, cnf.id, `[${source}]`);
    const balances = await UniversalWalletFetcher(type, cnf);
    results[cnf.id].push(...balances);
    if (['firstrade', 'ibkr'].includes(type)) {
      for (const { asset, price } of balances) {
        stock_prices[asset] = price;
      }
    }
    if (type == 'binance') {
      if (!positions[cnf.id]) {
        positions[cnf.id] = [];
      }
      try {
        const client = Binance({
          apiKey: cnf.APIKEY,
          apiSecret: cnf.APISECRET,
        });
        const info = await client.futuresPositionRisk();

        const binancePositions = info
          .filter(x => +(x.positionAmt) !== 0)
          .map(({ symbol, positionAmt, unRealizedProfit, markPrice, notional }) => ({
            symbol,
            notional: +notional,
            markPrice: +markPrice,
            positionAmt: +positionAmt,
            unRealizedProfit: +unRealizedProfit,
          }));
        positions[cnf.id].push(...binancePositions);
      } catch (err) {
        console.error(`Failed to fetch Binance futures positions for ${cnf.id}:`, err.message);
      }
    }
  }

  let assets = [];
  for (const id of Object.keys(results)) {
    const res = {
      time: Date.now(),
      estimate_total_cost: 0,
      data: results[id],
      positions: positions[id] || [],
    };
    await database.doc(`asset/${id}`).set(res);

    assets = _.union(
      assets,
      results[id].map(x => x.asset),
    );
  }

  const today = (new Date()).toISOString().slice(0, 10);
  const price_map = await constructPriceMap(assets, stock_prices);

  await database.doc(`price/history/snapshots/${today}`).set(price_map);

  // update NAV
  for (const id of Object.keys(results)) {
    const nav = _.sum(results[id].map(a => (price_map[a.asset] || 0) * a.size));
    await database.doc(`nav/${id}`).set(
      { [today]: nav },
      { merge: true },
    );
  }

  process.exit(0);
})();
