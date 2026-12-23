/* ============================================================
   MyLabourRights Backend — PayFast Payment Function
   POST /.netlify/functions/pay
   Body: { caseId, caseType, returnUrl }  (the server sets the price)
   Returns: { redirectUrl }  -> frontend redirects user to PayFast

   PayFast is South Africa's most common payment gateway and works
   with a free merchant account. This builds the signed redirect URL.

   ENV VARS (Netlify dashboard):
     PAYFAST_MERCHANT_ID   - from your PayFast account
     PAYFAST_MERCHANT_KEY  - from your PayFast account
     PAYFAST_PASSPHRASE    - set in PayFast settings (recommended)
     PAYFAST_MODE          - 'sandbox' for testing, 'live' for real
   ============================================================ */

const { phpEncode, signRequest } = require('./payfast');

/* Origins allowed to call the payment function — must match ai.js. */
const ALLOWED_ORIGINS = [
  'https://mylabourrights.co.za',
  'https://www.mylabourrights.co.za',
  'https://chipper-manatee-569bf6.netlify.app',
];

function corsHeaders(event) {
  const origin = (event.headers['origin'] || '').trim();
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
    'Content-Type': 'application/json',
    'X-Content-Type-Options': 'nosniff',
  };
}

exports.handler = async (event, _ctx, deps = {}) => {
  const headers = corsHeaders(event);
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers };
  if (event.httpMethod !== 'POST')
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'method' }) };

  const MID = process.env.PAYFAST_MERCHANT_ID;
  const MKEY = process.env.PAYFAST_MERCHANT_KEY;
  const PASS = process.env.PAYFAST_PASSPHRASE || '';
  const MODE = process.env.PAYFAST_MODE || 'sandbox';

  if (!MID || !MKEY) {
    return {
      statusCode: 200, headers,
      body: JSON.stringify({ fallback: true, message: 'PayFast is not configured.' }),
    };
  }

  let body;
  try { body = JSON.parse(event.body || '{}'); }
  catch { return { statusCode: 400, headers, body: JSON.stringify({ error: 'bad json' }) }; }

  const { caseId, caseType, returnUrl } = body || {};
  const PRICES = { personal: 199, grievance: 99, offtopic: 100 }; // keep in sync with CASE_TYPES; the server decides the price
  if (typeof caseId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(caseId) || !Object.hasOwn(PRICES, caseType))
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'missing or invalid fields' }) };

  const host = MODE === 'live'
    ? 'https://www.payfast.co.za/eng/process'
    : 'https://sandbox.payfast.co.za/eng/process';

  const itemNames = {
    personal: 'MyLabourRights — Personal CCMA Case (6 months)',
    grievance: 'MyLabourRights — Company Grievance Case (6 months)',
    offtopic: 'MyLabourRights — Additional Case (6 months)',
  };

  const SITE = (process.env.URL || 'https://mylabourrights.co.za').replace(/\/$/, '');
  const serverAmount = PRICES[caseType];
  const safeReturn = (typeof returnUrl === 'string' && (returnUrl === SITE || returnUrl.startsWith(SITE + '/'))) ? returnUrl.split('?')[0] : SITE + '/';
  try {
    const store = deps.store || (globalThis.__mlrBlobs || require('@netlify/blobs')).getStore('payments');
    const old = await store.get(caseId, { type: 'json' });
    // keep the last confirmed payment, so starting a renewal can never lock a paid case
    await store.setJSON(caseId, { ...(old && old.paid ? old : { paid: false }), caseType, amount: serverAmount, createdAt: Date.now() });
  } catch (e) {
    // Never take money we could not record: the case would stay locked.
    console.error('payments store unavailable', e.message);
    return { statusCode: 503, headers, body: JSON.stringify({ error: 'payments_unavailable' }) };
  }

  const data = {
    merchant_id: MID,
    merchant_key: MKEY,
    return_url: safeReturn + '?payreturn=' + encodeURIComponent(caseId),
    cancel_url: safeReturn + '?paycancel=1',
    notify_url: SITE + '/.netlify/functions/pay-notify',
    m_payment_id: caseId,
    amount: Number(serverAmount).toFixed(2),
    item_name: itemNames[caseType] || 'MyLabourRights Case',
    custom_str1: caseType || '',
  };
  data.signature = signRequest(data, PASS);

  const query = Object.keys(data)
    .map(k => `${k}=${phpEncode(data[k])}`)
    .join('&');

  return {
    statusCode: 200, headers,
    body: JSON.stringify({ redirectUrl: `${host}?${query}` }),
  };
};
