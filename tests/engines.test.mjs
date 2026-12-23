// Deadlines, dispute types and quotas, run against the shipped index.html in SA time.
process.env.TZ = 'Africa/Johannesburg';
import { loadApp, ok, eq, summary } from './load-app.mjs';
const { run, close } = await loadApp();

console.log('\nPublic holidays');
for (const d of ['2026-04-03', '2026-04-06', '2026-08-10', '2027-03-22', '2027-03-26', '2027-03-29', '2027-12-27', '2028-04-14', '2028-04-17'])
  ok(run(`Holidays.is(new Date('${d}T00:00:00'))`), d + ' is a holiday');
for (const d of ['2027-04-16', '2027-04-19', '2026-12-28']) ok(!run(`Holidays.is(new Date('${d}T00:00:00'))`), d + ' is not');

console.log('\nDeadlines');
const dl = (k, d, p) => run(`Deadline.compute('${k}','${d}'${p ? `,'${p}'` : ''})`);
let r = dl('unfair_dismissal', '2026-11-28');
eq([r.deadlineDate, r.daysLeft, r.status], ['2026-12-28', 6, 'soon'], 'dismissed 28 Nov: 28 Dec, 6 days left');
eq(dl('automatically_unfair', '2026-12-18').deadlineDate, '2027-01-18', 'automatically unfair is 30 days; Sunday moves to Monday');
eq(dl('unfair_dismissal', '2026-11-26').deadlineDate, '2026-12-28', '26 Dec holiday, then Sunday: moves to Monday');
eq(dl('unfair_dismissal', '2026-12-10').deadlineDate, '2027-01-09', 'a Saturday is NOT extended');
eq(dl('unfair_labour_practice', '2026-09-30').deadlineDate, '2026-12-29', 'ULP 90 days');
eq(dl('unfair_discrimination', '2026-08-31').deadlineDate, '2027-03-01', 'six months from 31 Aug: end of Feb (Sunday) then Monday');
eq(dl('unfair_discrimination', '2026-07-15').deadlineDate, '2027-01-15', 'EEA is calendar months, not 180 days');
eq(dl('unfair_dismissal', '2026-11-22').status, 'urgent', 'last day today is urgent, not missed');
eq(dl('unfair_dismissal', '2026-11-20').status, 'missed', 'two days late is missed');
eq(dl('unfair_dismissal', '2026-11-01', 'month').status, 'unsure', 'only the month known: never "passed"');
eq(dl('unfair_dismissal', '2026-10-01', 'month').status, 'missed', 'whole month too old: passed');
eq(dl('bcea_money_claim', '2023-11-01').status, 'rolling', 'old wage claim still has claimable months');
eq(dl('unfair_dismissal', '2027-05-01'), null, 'future date gives no deadline');
eq(dl('unfair_dismissal', '2026-02-31'), null, 'impossible date rejected');
eq(run(`Deadline.forCase({disputeKey:'unfair_dismissal',incidentDate:'2026-11-01',autoFilled:true}).status`), 'unsure', 'cases from the old intake are treated as estimates');
const bad = run(`(()=>{let n=0;for(let i=0;i<1100;i++){const s=new Date(2026,0,1+i);const d=Deadline.lastDay({days:30},s);
  const raw=new Date(2026,0,31+i);if(d<raw||d.getDay()===0||Holidays.is(d))n++;
  let q=new Date(raw);while(q.getDay()===0||Holidays.is(q))q=new Date(q.getFullYear(),q.getMonth(),q.getDate()+1);if(+q!==+d)n++;}return n})()`);
eq(bad, 0, '1,100 start dates follow s4 of the Interpretation Act');

console.log('\nDispute types');
const T = [
  ['', 'My boss fired me yesterday without a hearing', 'unfair_dismissal'], ['', 'I was dismissed after I told them I am pregnant', 'automatically_unfair'],
  ['', 'They fired me because I joined NUMSA', 'automatically_unfair'], ['', 'The company has 20 employees and I was fired for stealing which I did not do', 'unfair_dismissal'],
  ['', 'I worked there 15 years, 40 people work there, boss does not pay my overtime', 'bcea_money_claim'], ['', 'I had no choice but to work Sundays without extra pay', 'bcea_money_claim'],
  ['', 'My manager keeps touching me and asks for sex', 'unfair_discrimination'], ['', 'I was demoted from supervisor to cleaner', 'unfair_labour_practice'],
  ['', 'I am a domestic worker earning R20 an hour', 'nmw_underpayment'], ['', 'They want to retrench me and gave me a letter', 'retrenchment_operational'],
  ['', 'I was moved to another branch and lost my allowance', 'unfair_labour_practice'], ['', 'Ek is afgedank sonder verhoor', 'unfair_dismissal'],
  ['', 'Ngixoshiwe emsebenzini ngaphandle kokulalelwa', 'unfair_dismissal'], ['', 'My contract was not renewed after 3 years of renewals', 'unfair_dismissal'],
  ['', 'I got a final written warning for being late', 'unfair_labour_practice'], ['', 'They did not pay my notice pay or leave when I resigned', 'bcea_money_claim'],
  ['', 'I reported fraud and then was suspended', 'unfair_labour_practice'], ['', 'I was called racist names by my supervisor', 'unfair_discrimination'],
  ['', 'I was suspended without pay for 3 months', 'unfair_labour_practice'], ['', 'My employer is not registered for UIF', 'uif_claim'],
  ['', 'I was dismissed for being HIV positive', 'automatically_unfair'], ['', 'I was forced to resign because boss shouted every day', 'constructive_dismissal'],
  ['', 'I was fired while on sick leave', 'unfair_dismissal'], ['', 'I embraced a colleague and got a warning', 'unfair_labour_practice'],
  ['dismissed', 'because I am pregnant', 'automatically_unfair'], ['dismissed', 'for stealing', 'unfair_dismissal'], ['retrenched', 'Retrenched with 60 others', 'retrenchment_large'],
  ['retrenched', '3 of us were retrenched', 'retrenchment_operational'], ['not_paid', 'Domestic worker R22/h', 'nmw_underpayment'], ['not_paid', 'I earn R45 per hour but no overtime', 'bcea_money_claim'],
  ['harassment', 'shouts at me', 'unfair_discrimination'], ['unfair_treat', 'demoted', 'unfair_labour_practice'], ['', 'hello', null],
];
for (const [a, t, want] of T) eq(run(`classifyDispute(${JSON.stringify(a)},${JSON.stringify(t)})`), want, (a ? '[' + a + '] ' : '') + t.slice(0, 60));

console.log('\nLegal figures');
eq(run('LEGAL_FACTS.bceaEarningsThreshold.value'), 269600.90, 'earnings threshold');
eq(run('["domestic","farm"].map(k=>LEGAL_FACTS.sectoralDeterminations[k].hourly)'), [30.23, 30.23], 'domestic and farm workers get the full minimum wage');

console.log('\nSafety and off-topic');
for (const [t, w] of [['I was raped by my supervisor and then dismissed', 'harm'], ['he keeps touching me', 'harm'], ['I want to kill myself', 'self'], ['please keep in touch about the strike', null], ['they threatened to fire me', null]])
  eq(run(`detectSafetyFlag(${JSON.stringify(t)})`), w, t);
for (const t of ['I was fired yesterday and have rent to pay', 'They will not give me parental leave', 'My boss fired me after a car accident at work', 'My current job'])
  ok(!/redirect/.test(await run(`CaseEngine.respond({id:'t',caseType:'personal'},${JSON.stringify(t)}).then(r=>r.kind)`)), 'on topic: ' + t);
eq(await run(`CaseEngine.respond({id:'t',caseType:'personal'},'I want a divorce').then(r=>r.kind)`), 'redirect', 'divorce is off topic');

console.log('\nFile completeness and quota');
eq(run(`CaseStrength.compute({disputeKey:'unfair_dismissal'},[{name:'dismissal hearing payslip contract.jpg'}],0).elements.filter(e=>e.coverage===1).length`), 1, 'one file counts for one part only');
ok(run(`Quota.expired({caseType:'validity_check',trialEnds:0})===false && Quota.status({caseType:'validity_check'}).left===10`), 'situation check is free, never expired, with a daily limit');
ok(run(`stripCites('See <cite law="LRA s188">fair reason</cite> now')==='See fair reason (LRA s188) now'`), 'citations stripped for plain text');
ok(!run(`Views._fmt('<cite law="LRA s188">x</cite><img src=x onerror=1>')`).includes('<img'), 'citations never let HTML through');

console.log('\nTools fit the dispute type');
for (const k of ['unfair_dismissal','automatically_unfair','constructive_dismissal','retrenchment_operational','retrenchment_large','bcea_money_claim','nmw_underpayment','unfair_discrimination','unfair_labour_practice']) {
  const a = JSON.stringify(run(`EmployerAttack.analyse({disputeKey:'${k}'},[])`));
  ok(k === 'unfair_labour_practice' ? /186\(2\)/.test(a) : !/186\(2\)|benefit was|unfair labour practice/i.test(a), k + ': employer arguments fit');
  ok(run(`EmployerAttack.analyse({disputeKey:'${k}'},[]).matrix.length`) >= 6, k + ': enough arguments');
  ok(!/before referring or proceeding/i.test(a), k + ': never says wait before referring');
  ok(run(`CrossExam.questions('${k}').length`) > 4, k + ': has its own practice questions');
  ok(run(`JSON.stringify(Citation.build('${k}').law)!==JSON.stringify(CITATIONS.general)`), k + ': has its own law');
}
for (const t of ['docs', 'notes', 'timeline'])
  ok(!/dismiss|union/i.test(run(`JSON.stringify(getEmptyStateContent('${t}','uif_claim'))`)), 'UIF ' + t + ' does not mention dismissal');
for (const [d, want] of [['2026-11-28', true], ['2026-10-01', true], ['2026-12-20', false]])
  eq(run(`!!CaseStrength.compute({disputeKey:'unfair_dismissal',incidentDate:'${d}'},[],0).nextSteps[0].refer`), want, d + ': refer first when time is short');
ok(!run(`CaseStrength.compute({disputeKey:'unfair_dismissal',incidentDate:'2026-11-28',referredAt:1},[],0).nextSteps[0].refer`), 'not after it was referred');

console.log('\nDay strip');
const strip = (from) => run(`(()=>{const b=[...dayStrip('${from}',Deadline.compute('unfair_dismissal','${from}')).matchAll(/<i [^>]*class="(\\w*)"/g)].map(m=>m[1]);return [b.length,b.filter(x=>x==='past').length,b.indexOf('today'),b.filter(x=>x==='over').length]})()`);
eq(strip('2026-12-22'), [30, 0, 0, 0], 'dismissed today: the first block is today');
eq(strip('2026-12-05'), [30, 16, 16, 0], '17 of 30 days gone: 16 blocks full, then today');
eq(strip('2026-10-05'), [30, 0, -1, 30], 'time limit passed: all blocks show it');
close(); summary();
