// Whole journeys through the shipped page: intake, check, escalate, chat, backup, Back button.
process.env.TZ = 'Africa/Johannesburg';
import { loadApp, ok, eq, summary } from './load-app.mjs';
const txt = (a, s) => (a.w.document.querySelector(s) || {}).textContent || '';
const DBn = (a, s) => a.run(`DB.byIndex('${s}','caseId',State.activeCaseId).then(r=>r.length)`);

console.log('\nIntake keeps the exact date');
let a = await loadApp(); await a.signIn();
await a.intake('dismissed', '2026-11-28', 'No hearing');
ok(/28 Dec 2026/.test(txt(a, '#cfDl')), 'confirm screen shows the last day', txt(a, '#cfDl'));
await a.finish();
ok(/6/.test(txt(a, '.dcb-num')) && !/passed/i.test(txt(a, '.dcb')), 'home shows 6 days, not "passed"', txt(a, '.dcb'));
await a.click('#dlRedo'); await a.fill('#dlType', 'unfair_labour_practice'); await a.fill('#dlDate', '2026-11-30'); await a.click('#dlCalc'); await a.wait(80);
eq(a.run('State.cases[0].disputeKey+State.cases[0].incidentDate'), 'unfair_labour_practice2026-11-30', 'dispute type and date can be corrected');
eq(a.errors, [], 'no script errors'); a.close();

a = await loadApp(); await a.signIn(); await a.click('.intake-choice[data-v=dismissed]'); await a.fill('#iWhen', '2027-05-01'); await a.click('#iNext');
ok(/future/.test(txt(a, '#iWhenE')), 'future date refused'); a.close();

console.log('\nSituation check');
const check = async (ans, date) => { const b = await loadApp(); await b.signIn(); await b.click('#intakeSkip'); await b.click('#mcV');
  await b.click(`.checker-choice[data-v=${ans[0]}]`); await b.fill('#cM', date); await b.click('#cqN'); for (const v of ans.slice(1)) { await b.click(`.checker-choice[data-v=${v}]`); await b.wait(260); } await b.until('.verdict-card'); return b; };
a = await check(['dismissed', 'formal', 'strong', 'reinstatement'], '2026-10-15');
ok(!a.w.document.querySelector('.verdict-card.green') && /condonation/.test(txt(a, '.verdict-card')), 'dismissed in October is not green'); a.close();
a = await check(['dismissed', 'formal', 'strong', 'reinstatement'], '2026-12-15');
ok(a.w.document.querySelector('.verdict-card.green'), 'dismissed last week with proof is green'); a.close();
a = await check(['demoted', 'verbal', 'possible', 'stop'], '2026-12-01');
await a.click('#vP'); await a.until('#chatInput'); await a.fill('#chatInput', 'My manager demoted me on 1 December 2026'); await a.click('#chatAction'); for (let i = 0; i < 90 && a.w.document.querySelectorAll('.chat-msg').length < 3; i++) await a.wait(100);
ok(a.w.document.querySelectorAll('.chat-msg').length >= 3, 'free check can chat with Lee');
a.run("State.tab='dashboard';render()"); await a.wait(80);
ok(!a.w.document.querySelector('.screen-error') && a.w.document.querySelector('#dashUpgradeCheck'), 'its Home screen loads');
await a.click('#dashUpgradeCheck'); await a.until('#dpSkip'); eq(a.run('State.cases.length'), 2, 'and it can become a full case');
eq(a.errors, [], 'no script errors'); a.close();

console.log('\nEscalate a grievance');
a = await loadApp(); await a.signIn(); await a.intake('unfair_treat', '2026-12-01', 'I was demoted'); await a.finish();
await a.run(`(async()=>{const c=State.cases[0];await addDoc(c,new File(['letter'],'demotion letter.pdf',{type:'application/pdf'}));await DB.put('timeline',{id:'t1',caseId:c.id,order:0,date:'1 Dec',title:'Demoted',text:''});await DB.put('notes',{id:'n1',caseId:c.id,ts:1,text:'x',tag:'Manual'})})()`);
await a.click('.go-chip[data-o=failed]'); await a.wait(80); await a.click('#escalateToCCMA'); await a.click('#dpSkip'); await a.wait(80);
eq([await DBn(a, 'documents'), await DBn(a, 'timeline'), await DBn(a, 'notes')], [1, 1, 1], 'documents, timeline and notes are copied');
eq(a.run('State.cases.find(c=>c.id===State.activeCaseId).caseType'), 'personal', 'a CCMA case is open'); eq(a.errors, [], 'no script errors'); a.close();

console.log('\nLive chat');
let calls = 0; const bodies = [];
a = await loadApp({ fetch: async (u, o) => { calls++; bodies.push(JSON.parse(o.body)); await new Promise(r => setTimeout(r, 40)); return { json: async () => ({ text: 'You may have a claim. <cite law="LRA s188">fair reason</cite>', followUp: 'When?', evidence: [] }) }; } });
await a.signIn(); await a.intake('dismissed', '2026-12-18', 'Theft I did not do'); await a.finish(); a.run("State.tab='chat';render()"); await a.until('#chatInput'); await a.wait(60);
await a.fill('#chatInput', 'No hearing was held'); const b = a.w.document.querySelector('#chatAction'); b.click(); b.click(); b.click(); await a.wait(250);
eq(calls, 1, 'three taps send one question');
eq(a.run('State.cases[0].messageCount'), 1, 'live answers are counted'); eq(a.run('Quota.status(State.cases[0]).used'), 1, 'one question used');
ok(a.w.document.querySelector('.cite-chip') && !/<cite/.test(txt(a, '#chatScroll')), 'citations show as chips');
eq(bodies[0].caseSummary, 'Theft I did not do', 'intake summary reaches Lee'); ok(!bodies[0].history.some(h => h.text === 'No hearing was held'), 'question is not sent twice');
eq(a.errors, [], 'no script errors'); a.close();
a = await loadApp(); await a.signIn(); await a.intake('dismissed', '2026-12-18'); await a.finish(); a.run("State.tab='chat';render()"); await a.until('#chatInput'); await a.wait(60);
await a.fill('#chatInput', 'I was raped by my supervisor'); await a.click('#chatAction'); await a.wait(200);
ok(/0800 428 428/.test(txt(a, '.safety-card')), 'helpline shows without the AI'); eq(a.run('Quota.status(State.cases[0]).used'), 0, 'no AI answer, no question used'); a.close();

console.log('\nBackup and restore');
a = await loadApp(); await a.signIn(); await a.intake('dismissed', '2026-12-18'); await a.finish();
await a.run(`(async()=>{const c=State.cases[0];await addDoc(c,new File(['HELLO'],'dismissal letter.pdf',{type:'application/pdf'}));await DB.put('notes',{id:'n1',caseId:c.id,ts:1,text:'<img src=x onerror=1>',tag:'Manual'});await DB.put('users',{id:'u2',name:'Other',email:'o@o.co'});await DB.put('cases',{id:'c2',userId:'u2',caseType:'personal',name:'PRIVATE'})})()`);
const dump = await a.run('buildExport().then(JSON.stringify)');
ok(!dump.includes('PRIVATE') && !dump.includes('passHash'), 'backup holds only my data');
await a.run('Privacy.deleteAllLocal()');
eq(await a.run(`Promise.all([DB.all('cases'),DB.all('users'),DB.all('documents')]).then(r=>r.map(x=>x.length))`), [1, 1, 0], 'delete removes me and leaves the other user'); a.close();
const c = await loadApp(); await c.signIn(); c.w.__d = dump;
eq(await c.run('applyImport(JSON.parse(window.__d))'), 1, 'restores into a different account'); eq(await c.run('applyImport(JSON.parse(window.__d))'), 0, 'restoring twice adds nothing');
eq(await c.run(`DB.byIndex('cases','userId',State.user.id).then(async r=>{const d=(await DB.byIndex('documents','caseId',r[0].id))[0];return [r[0].incidentDate,r[0].datePrecision,(await DB.byIndex('notes','caseId',r[0].id)).length,d.name,d.blob.size]})`), ['2026-12-18', 'day', 1, 'dismissal letter.pdf', 5], 'dates, notes and the file itself come back');
c.w.__e = JSON.stringify({ version: 2, cases: [{ id: 'x"><img>', caseType: 'constructor', name: 'n', disputeKey: '__proto__', status: '<img>', incidentDate: 'zz' }] });
eq(await c.run(`applyImport(JSON.parse(window.__e)).then(()=>DB.byIndex('cases','userId',State.user.id)).then(r=>r.filter(x=>x.name==='n').map(x=>[x.caseType,x.disputeKey,x.status,x.incidentDate])[0])`), ['personal', null, 'Intake', null], 'hostile backup fields are neutralised'); c.close();

console.log('\nBack button');
a = await loadApp(); await a.signIn(); await a.intake('dismissed', '2026-12-18'); await a.finish();
for (const t of ['chat', 'docs', 'prepare']) { a.run(`State.tab='${t}';render()`); await a.wait(20); }
const seen = []; for (let i = 0; i < 4; i++) { a.w.history.back(); await a.wait(60); seen.push(a.run('State.screen+"/"+State.tab')); }
eq(seen, ['app/docs', 'app/chat', 'app/dashboard', 'app/dashboard'], 'Back walks the tabs, never reopens a finished intake'); a.close();

console.log('\nAccounts');
a = await loadApp(); a.run("State.lang='af';render()"); await a.click('#navStart'); eq((await a.until('#auLang')).value, 'af', 'sign-up keeps the chosen language');
await a.fill('#auName', 'Thabo M'); await a.fill('#auEmail', 't@x.co.za'); await a.fill('#auPass', 'password1'); a.w.document.querySelector('#auForm').requestSubmit(); await a.until('#onbNext'); eq(a.run('State.lang'), 'af', 'Enter submits, and Afrikaans stays on'); a.close();

console.log('\nPayment');
a = await loadApp(); await a.signIn(); await a.intake('dismissed', '2026-12-18'); await a.finish(); a.run('openPaywall(State.cases[0])'); await a.click('#pwPay'); await a.wait(80);
ok(a.run("State.cases[0].subscription") !== 'paid', 'payments switched off never marks a case paid'); a.close();
console.log('\nDate check on the home page');
a = await loadApp(); await a.fill('#clkDate', '2026-12-05');
ok(/4 January 2027/.test(txt(a, '#clkOut')) && /13 days left/.test(txt(a, '#clkOut')), 'shows the last day without an account');
await a.click('#heroStart'); await a.click('#googleBtn'); for (let i = 0; i < 4; i++) await a.click('#onbNext');
await a.fill('#iFree', 'No hearing'); await a.click('#iNext'); await a.until('#iConfirm');
ok(/04 Jan 2027/.test(txt(a, '#cfDl')), 'the date carries over into the case'); a.close();
a = await loadApp(); await a.fill('#clkDate', '2027-02-01'); ok(/future/.test(txt(a, '#clkOut')), 'a future date is explained'); a.close();
summary();
