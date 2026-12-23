/* Rules the compiler would enforce in Rust or Lean, checked here instead:
     - every dispute type is handled in every table (an exhaustive match)
     - the time-limit rules hold for every day of a whole range, not for samples
     - filler wording, emoji and em dashes do not come back into the app's text */
import { readFileSync } from 'node:fs';
import { loadApp, ok, eq, summary } from './load-app.mjs';
const { run, close } = await loadApp({ now: '2032-01-05T10:00:00+02:00' });   // after the range tested, so no date is in the future

console.log('\nEvery dispute type is handled everywhere');
const types = run('Object.keys(DISPUTE_TYPES)');
const missing = (label, test) => eq(types.filter((k) => !run(test(k))), [], label);
missing('has an English and an Afrikaans name', (k) => `!!(DISPUTE_TYPES['${k}'].label && DISPUTE_TYPES['${k}'].label_af)`);
missing('has its own law', (k) => `Citation.build('${k}').law.length > 0 && JSON.stringify(Citation.build('${k}').law) !== JSON.stringify(CITATIONS.general)`);
missing('has a next step in Afrikaans for each part', (k) => `CaseStrength.compute({disputeKey:'${k}'},[],0).elements.every(e => CaseStrength.AF[e.key] && CaseStrength.WHY[e.key])`);
missing('has employer arguments, or is not a CCMA dispute', (k) => `'${k}' === 'uif_claim' || EmployerAttack.analyse({disputeKey:'${k}'},[]).matrix.length > 5`);
missing('weights add up to 100', (k) => `CaseStrength.compute({disputeKey:'${k}'},[],0).elements.reduce((n,e)=>n+e.weight,0) === 100`);

console.log('\nTime limits, for every day from 2024 to 2031');
const broken = run(`(() => {
  const day = 86400000, bad = [], iso = (d) => d.toISOString().slice(0, 10);
  for (const k of ['unfair_dismissal', 'automatically_unfair', 'constructive_dismissal', 'retrenchment_operational', 'retrenchment_large', 'unfair_labour_practice', 'unfair_discrimination']) {
    const wait = k === 'unfair_labour_practice' ? 90 : k === 'unfair_discrimination' ? 0 : 30;
    let before = '';
    for (let t = Date.UTC(2024, 0, 1); t <= Date.UTC(2031, 11, 31); t += day) {
      const from = iso(new Date(t)), r = Deadline.compute(k, from), last = r && r.deadlineDate;
      const gap = (Date.parse(last) - t) / day;
      if (!last) bad.push(k + ' ' + from + ' no date');
      else if (wait && (gap < wait || gap > wait + 5)) bad.push(k + ' ' + from + ' gap ' + gap);
      else if (!wait && (gap < 181 || gap > 190)) bad.push(k + ' ' + from + ' gap ' + gap);
      else if (new Date(last + 'T00:00:00Z').getUTCDay() === 0) bad.push(k + ' ' + from + ' ends on a Sunday');
      else if (last < before) bad.push(k + ' ' + from + ' goes backwards');
      before = last || before;
    }
  }
  return bad.slice(0, 5);
})()`);
eq(broken, [], 'never short, never on a Sunday, never backwards');

console.log('\nWording');
const lines = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').split('\n');
const start = lines.indexOf("'use strict';");
const text = [];
let comment = false, prompt = false;
lines.forEach((l, i) => {
  if (i <= start) return;
  if (/^\s*\/\*/.test(l)) comment = true;
  if (/PERSONA|ACTION_PROMPTS = \{|const prompt = `/.test(l)) prompt = true;
  if (!comment && !prompt && !/^\s*\/\//.test(l)) text.push([i + 1, l.replace(/\s\/\/\s[^'"`]*$/, '').replace(/\/\*.*?\*\//g, '')]);
  if (/\*\//.test(l)) comment = false;
  if (prompt && /^\s*\};|`;\s*$|`\)/.test(l)) prompt = false;
});
const find = (re, skip = /$^/) => text.filter(([, l]) => re.test(l) && !skip.test(l)).map(([n, l]) => n + ': ' + l.trim().slice(0, 90));
eq(find(/ (?:—|\\u2014) /, /replace\(\//), [], 'no em dashes');
eq(find(/[\u{1F000}-\u{1FAFF}\u2705\u274C\u26A0]|\\ud83[c-e]|&#x(?:1F|27|26)/u), [], 'no emoji as icons');
eq(find(/\b(seamless|leverage|empower|supercharge|game.chang|cutting.edge|world.class|delve|elevate|heart of|spine of|power balance|half the battle|doing a lot of work)\b/i), [], 'no filler phrases');
close(); summary();
