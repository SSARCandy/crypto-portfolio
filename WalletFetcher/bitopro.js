const axios = require('axios').default;
const crypto = require('crypto');

async function walletFetcher(credentials) {
  const identity = credentials.email || credentials.identity;
  const params = identity
    ? { identity, nonce: Date.now() }
    : { nonce: Date.now() };
  const payload = Buffer.from(JSON.stringify(params)).toString('base64');
  const sign = crypto
    .createHmac('sha384', credentials.APISECRET)
    .update(payload)
    .digest('hex');

  const res = await axios.get('https://api.bitopro.com/v3/accounts/balance', {
    headers: {
      'X-BITOPRO-APIKEY': credentials.APIKEY,
      'X-BITOPRO-PAYLOAD': payload,
      'X-BITOPRO-SIGNATURE': sign,
      'Content-Type': 'application/json',
    },
  });

  const list = res.data && Array.isArray(res.data.data) ? res.data.data : null;
  if (!list) {
    throw new Error('Invalid BitoPro balance response');
  }

  const result = list
    .map(x => ({
      asset: String(x.currency || '').toUpperCase(),
      size: +x.amount,
      wallet: 'bitopro',
    }))
    .filter(x => x.asset && Number.isFinite(x.size) && x.size > 0);

  return result;
}

module.exports = walletFetcher;
