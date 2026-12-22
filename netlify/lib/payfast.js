/* Shared PayFast signing rules (used for sending a payment and checking one). */
const crypto = require('crypto');

/* PayFast signs with PHP's urlencode(). JavaScript's encodeURIComponent leaves
   ! ' ( ) * ~ as they are; PHP encodes them. Without this, an item name such as
   "... (6 months)" fails with a signature mismatch. */
const phpEncode = (v) => encodeURIComponent(String(v))
  .replace(/[!'()*~]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())
  .replace(/%20/g, '+');

const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
const withPass = (s, pass) => (pass ? s + '&passphrase=' + phpEncode(pass.trim()) : s);

/* Payment request: fields in order, blank ones left out. */
function signRequest(fields, pass) {
  const s = Object.keys(fields)
    .filter(k => fields[k] !== '' && fields[k] != null)
    .map(k => k + '=' + phpEncode(String(fields[k]).trim())).join('&');
  return md5(withPass(s, pass));
}

/* Payment notification (ITN): every field before `signature`, blank ones INCLUDED. */
function parseITN(raw) {
  const pairs = [];
  let signature = null;
  const dec = (x) => decodeURIComponent((x || '').replace(/\+/g, ' '));
  for (const part of String(raw || '').split('&')) {
    if (!part) continue;
    const i = part.indexOf('=');
    const k = dec(i < 0 ? part : part.slice(0, i)), v = dec(i < 0 ? '' : part.slice(i + 1));
    if (k === 'signature') { signature = v; break; }      // nothing after it is signed
    pairs.push([k, v]);
  }
  const paramString = pairs.map(([k, v]) => k + '=' + phpEncode(v)).join('&');
  return { data: Object.fromEntries(pairs), signature, paramString };
}
function validITN(itn, pass) {
  if (!itn.signature) return false;
  const want = Buffer.from(md5(withPass(itn.paramString, pass)));
  const got = Buffer.from(String(itn.signature).toLowerCase());
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

module.exports = { phpEncode, signRequest, parseITN, validITN };
