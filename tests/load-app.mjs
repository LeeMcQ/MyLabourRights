/* Loads the REAL public/index.html in jsdom, so tests exercise shipped code
   (the old tests ran against pasted copies and could not catch regressions). */
import { JSDOM } from 'jsdom';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import fs from 'fs';
import { Blob, File } from 'buffer';
import { webcrypto } from 'crypto';
const source = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

export async function loadApp({ now = '2026-12-22T10:00:00+02:00', url = 'https://mylabourrights.co.za/', fetch: f, idb, html = source } = {}) {
  const errors = [];
  const base = new Date(now).getTime(), started = Date.now();
  const dom = new JSDOM(html, {
    url, runScripts: 'dangerously', pretendToBeVisual: true,
    beforeParse(w) {
      const Real = w.Date;
      class Fake extends Real {
        constructor(...a) { if (a.length) super(...a); else super(base + (Date.now() - started)); }
        static now() { return base + (Date.now() - started); }
      }
      w.Date = Fake;
      w.indexedDB = idb || new IDBFactory(); w.IDBKeyRange = IDBKeyRange;
      Object.defineProperty(w, 'crypto', { value: webcrypto });
      w.TextEncoder = TextEncoder; w.structuredClone = structuredClone;
      // Node's own Blob survives IndexedDB cloning; jsdom's does not.
      w.Blob = Blob; w.File = File;
      w.FileReader = class { readAsDataURL(b) { b.arrayBuffer().then(x => { this.result = `data:${b.type};base64,` + Buffer.from(x).toString('base64'); this.onload(); }); } };
      w.scrollTo = () => {}; w.matchMedia = () => ({ matches: false });
      w.fetch = f || (async () => ({ json: async () => ({ fallback: true }) }));
      w.confirm = () => true;
      w.HTMLElement.prototype.scrollIntoView = () => {};
      Object.defineProperty(w.HTMLElement.prototype, 'innerText', { get() { return this.textContent; }, set(v) { this.textContent = v; } });
      w.addEventListener('error', e => errors.push(e.message));
      w.addEventListener('unhandledrejection', e => errors.push(String(e.reason)));
    },
  });
  const w = dom.window;
  const run = (code) => w.eval(code);
  const wait = (ms = 30) => new Promise(r => setTimeout(r, ms));
  const until = async (sel, ms = 4000) => {
    const t = Date.now();
    while (Date.now() - t < ms) { const e = w.document.querySelector(sel); if (e) return e; await wait(15); }
    throw new Error('never appeared: ' + sel);
  };
  await until('#navStart, .app-shell, .info-page');
  const click = async (sel) => { (await until(sel)).click(); await wait(20); };
  const fill = async (sel, v) => { const e = await until(sel); e.value = v; e.dispatchEvent(new w.Event('input', { bubbles: true })); e.dispatchEvent(new w.Event('change', { bubbles: true })); };
  const signIn = async () => { await click('#navStart'); await click('#googleBtn'); for (let i = 0; i < 4; i++) await click('#onbNext'); await until('.intake-choice'); };
  const intake = async (situation, date, text = 'Something happened') => {
    await click(`.intake-choice[data-v=${situation}]`); await until('#iWhen'); if (date) await fill('#iWhen', date);
    await click('#iNext'); await fill('#iFree', text); await click('#iNext'); await until('#iConfirm');
  };
  const finish = async () => { await click('#iConfirm'); await click('#dpSkip'); await until('.app-shell'); await wait(80); };
  return { dom, w, run, wait, until, click, fill, signIn, intake, finish, errors, close: () => w.close() };
}
let pass = 0, fail = 0;
export const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ✅ ', m); } else { fail++; console.log('  ❌ ', m, extra); } };
export const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
export const summary = () => { console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); };
