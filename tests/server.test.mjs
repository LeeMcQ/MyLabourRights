// Payment signing, payment storage, blog access and AI routing.
import { createRequire } from 'module'; import crypto from 'crypto'; import fs from 'fs';
import { ok, eq, summary } from './load-app.mjs';
const require = createRequire(import.meta.url);
Object.assign(process.env, { PAYFAST_PASSPHRASE: 'jt7NOE43FZPn', PAYFAST_MERCHANT_ID: '10000100', PAYFAST_MERCHANT_KEY: '46f0cd694581a', URL: 'https://mylabourrights.co.za' });
const pay = require('../netlify/lib/pay.js').handler, notify = require('../netlify/lib/pay-notify.js').handler, status = require('../netlify/lib/pay-status.js').handler;
const php = (s) => encodeURIComponent(s).replace(/[!'()*~]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()).replace(/%20/g, '+');
const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const mk = () => { const m = new Map(); return { m, get: async k => m.get(k) ?? null, setJSON: async (k, v) => void m.set(k, v) }; };
const start = (b, store) => pay({ httpMethod: 'POST', headers: {}, body: JSON.stringify(b) }, {}, { store });
const itn = (o = {}) => { const f = { m_payment_id: 'case_1', pf_payment_id: '1', payment_status: 'COMPLETE', item_name: 'X (6 months)', item_description: '', amount_gross: '199.00', custom_str1: 'personal', custom_str2: '', name_first: "O'Neil", name_last: '', email_address: '', merchant_id: '10000100', ...o };
  const s = Object.entries(f).map(([k, v]) => k + '=' + php(v)).join('&'); return s + '&signature=' + md5(s + '&passphrase=' + php('jt7NOE43FZPn')); };
const send = (body, store, validate = async () => true) => notify({ httpMethod: 'POST', body }, {}, { store, validate });

console.log('\nStarting a payment');
for (const [t, price] of [['personal', '199.00'], ['grievance', '99.00'], ['offtopic', '100.00']]) {
  const r = await start({ caseId: 'case_1', caseType: t, amount: 1 }, mk()); const q = [...new URL(JSON.parse(r.body).redirectUrl).searchParams];
  const s = q.filter(([k, v]) => k !== 'signature' && v !== '').map(([k, v]) => k + '=' + php(v.trim())).join('&') + '&passphrase=' + php('jt7NOE43FZPn');
  eq([Object.fromEntries(q).signature, Object.fromEntries(q).amount], [md5(s), price], t + ': signature matches PayFast\'s PHP sample, server sets the price');
}
eq((await start({ caseId: 'case_1', caseType: 'weird', amount: 1 }, mk())).statusCode, 400, 'unknown plan refused');
eq((await start({ caseId: 'case_1', caseType: 'personal' }, { get: async () => { throw new Error('down'); } })).statusCode, 503, 'no payment starts if it cannot be recorded');

console.log('\nConfirming a payment');
const S = mk(); await start({ caseId: 'case_1', caseType: 'personal' }, S); const paid = () => !!S.m.get('case_1').paid;
await send(itn().replace(/&signature=.*/, ''), S); ok(!paid(), 'unsigned rejected');
await send(itn().replace(/signature=./, 'signature=0'), S); ok(!paid(), 'bad signature rejected');
await send(itn({ amount_gross: '1.00' }), S); ok(!paid(), 'wrong amount rejected');
await send(itn({ merchant_id: '9' }), S); ok(!paid(), 'other merchant rejected');
await send(itn(), S, async () => false); ok(!paid(), 'failed PayFast check rejected');
await send(itn({ payment_status: 'CANCELLED' }), S); ok(!paid(), 'cancelled ignored');
await send(itn(), S); ok(paid(), 'real-shaped confirmation (blank fields) marks it paid');
await start({ caseId: 'case_1', caseType: 'personal' }, S); ok(paid(), 'starting a renewal does not lock a paid case');
eq((await send(itn(), { get: async () => { throw new Error('down'); } })).statusCode, 500, 'storage trouble asks PayFast to retry');
eq(JSON.parse((await status({ queryStringParameters: { caseId: 'case_1' } }, {}, { store: S })).body).paid, true, 'pay-status says paid');

console.log('\nBlog function');
const blog = require('../netlify/lib/blog.js').handler, B = (h) => blog({ httpMethod: 'POST', headers: h, body: '{"action":"publish","post":{}}' });
delete process.env.ADMIN_TOKEN; eq((await B({})).statusCode, 401, 'off without a token'); eq((await B({ 'x-admin-token': '' })).statusCode, 401, 'blank token refused');
process.env.ADMIN_TOKEN = 'a-long-secret-token-1'; eq((await B({ 'x-admin-token': 'wrong' })).statusCode, 401, 'wrong token refused'); eq((await B({ 'x-admin-token': 'a-long-secret-token-1' })).statusCode, 200, 'right token accepted');

console.log('\nAI routing');
const { _classify: k } = require('../netlify/lib/ai.js');
for (const [t, w] of [['Hi', 'easy'], ['thank you Lee', 'easy'], ['What is conciliation?', 'easy'], ['Hi Lee, I was raped by my supervisor and then dismissed', 'hard'], ['ok they fired me because I am pregnant', 'hard'], ['I was fired yesterday', 'hard'], ['My baas het my afgedank', 'hard'], ['ngixoshiwe emsebenzini', 'hard'], ['thanks but can I still go after 40 days?', 'hard'], ['They changed my shift', 'medium']]) eq(k(t), w, t);

console.log('\nNetlify wrappers');
const adapt = require('../netlify/lib/adapt.js');
{
  // Storage must be imported at the top of every function, or Netlify leaves it out of the bundle.
  const { readdirSync, readFileSync } = await import('node:fs');
  const dir = new URL('../netlify/functions/', import.meta.url);
  for (const f of readdirSync(dir)) ok(/^import '\.\.\/lib\/blobs\.mjs';/.test(readFileSync(new URL(f, dir), 'utf8')), f + ' bundles Netlify Blobs');
}
const res = await adapt(async (e) => ({ statusCode: 201, headers: { 'X-A': e.queryStringParameters.q + e.headers['x-nf-client-connection-ip'] }, body: e.body }))(new Request('https://x.co/?q=1', { method: 'POST', body: 'hey' }), { ip: '2.2.2.2' });
eq([res.status, res.headers.get('x-a'), await res.text()], [201, '12.2.2.2', 'hey'], 'request and response are converted');
for (const f of fs.readdirSync(new URL('../netlify/functions/', import.meta.url))) ok(typeof (await import('../netlify/functions/' + f)).default === 'function', f + ' loads');
summary();
