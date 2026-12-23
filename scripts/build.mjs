/* Turns public/ (readable source) into dist/ (what visitors download).
     1. CSS is minified by Lightning CSS and JS by SWC. Both are written in Rust.
     2. The home page is drawn here, so a phone shows it before any app code arrives.
     3. App code moves to /assets/app.<hash>.js, which browsers keep until it changes.
     4. The result is opened and checked. If it does not start, the build fails
        and Netlify keeps the previous version online.
   Run: npm run build */
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { minify } from '@swc/core';
import { transform } from 'lightningcss';
import { loadApp } from '../tests/load-app.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const write = (p, text) => writeFileSync(new URL(p, ROOT), text);
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 10);
const kb = (text) => (Buffer.byteLength(text) / 1024).toFixed(0) + ' KB';
/** Takes out the only match, or stops the build. A silent miss would ship a broken page. */
function take(text, re, what) {
  const found = [...text.matchAll(re)];
  if (found.length !== 1) throw new Error(`build: expected one ${what}, found ${found.length}`);
  return [found[0], text.replace(found[0][0], () => '')];
}

const source = read('public/index.html');
rmSync(new URL('dist', ROOT), { recursive: true, force: true });
cpSync(new URL('public', ROOT), new URL('dist', ROOT), { recursive: true });
mkdirSync(new URL('dist/assets', ROOT), { recursive: true });

// 1. CSS
let page = source;
let style;
[style, page] = take(page, /<style>([\s\S]*?)<\/style>\n(?=<\/head>\n<body>)/g, 'page stylesheet');
const css = transform({
  filename: 'app.css', code: Buffer.from(style[1]), minify: true,
  targets: { chrome: 90 << 16, safari: 14 << 16, firefox: 90 << 16, samsung: 15 << 16 },
}).code.toString();

// 2. JS: every plain inline script, in order, as one file. Top-level names stay
//    as they are because the scripts share them.
const scripts = [...page.matchAll(/<script>\n([\s\S]*?)<\/script>\n/g)];
if (scripts.length !== 2) throw new Error(`build: expected 2 app scripts, found ${scripts.length}`);
for (const s of scripts) page = page.replace(s[0], () => '');
const { code: js } = await minify(scripts.map((s) => s[1]).join('\n;\n'), {
  module: false, compress: { toplevel: false, passes: 2 }, mangle: { toplevel: false }, ecma: 2020,
});
const jsPath = `/assets/app.${hash(js)}.js`;
write('dist' + jsPath, js);

// 3. Home page, drawn once here
const app = await loadApp({ now: new Date().toISOString() });
app.w.document.querySelector('#app > .screen').setAttribute('data-built', '');
const home = app.w.document.querySelector('#app').innerHTML.replace(/\n\s*/g, '\n');
app.close();
if (!home.includes('id="heroStart"')) throw new Error('build: the home page did not render');

/* Runs before anything is drawn: sets the theme, and hides the ready-made home
   page from people who are signed in or opened another page. A tap that comes
   before the app is ready is remembered and carried out by boot(). */
const gate = `(function(){var d=document.documentElement,t='light',s;try{t=localStorage.getItem('mlr-theme')||t;s=localStorage.getItem('mlr-signed-in')}catch(e){}`
  + `if(t!='auto')d.setAttribute('data-theme',t);if(s||location.pathname!='/'||location.search)d.className='booting';`
  + `addEventListener('click',window.__early=function(e){var b=e.target.closest&&e.target.closest('#app button');if(b&&b.id)window.__tap=b.id},true)})()`;

const put = (before, text) => {
  if (page.split(before).length !== 2) throw new Error('build: anchor not found: ' + before);
  page = page.replace(before, () => text);
};
page = page.replace(/<!--[\s\S]*?-->\n?/g, '');
put('</head>', `<script>${gate}</script>\n<style>${css}.booting #app{visibility:hidden}</style>\n<script defer src="${jsPath}"></script>\n</head>`);
put('<main class="app" id="app" tabindex="-1"></main>', `<main class="app" id="app" tabindex="-1">${home}</main>`);
write('dist/index.html', page);

// 4. Service worker: a new cache name for each new build
let sw = read('public/sw.js');
let version;
[version] = take(sw, /const CACHE_VERSION = '[^']+';/g, 'cache version');
sw = sw.replace(version[0], `const CACHE_VERSION = 'mlr-${hash(page + js + sw)}';`)
  .replace("  './manifest.json',\n", `  './manifest.json',\n  '.${jsPath}',\n`);
if (!sw.includes(jsPath)) throw new Error('build: app code is not in the offline list');
write('dist/sw.js', (await minify(sw, { module: false })).code);

// 5. Does the built page start?
const built = await loadApp({ html: page.replace(`<script defer src="${jsPath}"></script>`, '').replace('</body>', () => `<script>${js.replace(/<\/script/g, '<\\/script')}</script></body>`) });
await built.signIn();
await built.intake('dismissed', '2026-12-05'); await built.finish();
const chip = built.w.document.querySelector('.dcb-date')?.textContent;
if (chip !== '04 Jan 2027' || built.errors.length) throw new Error(`build: check failed (${chip}) ${built.errors}`);
built.close();
console.log(`page ${kb(source)} -> ${kb(page)}, app code ${kb(js)} in ${jsPath}`);
process.exit(0);
