/* An installed app stays in memory for days, and its idea of "today" goes stale: after a
   night in the background Home still showed yesterday's allowance until you changed tab. */
const vm = require('vm');
const { app } = require('./app-world');

let fails = 0;
const ok = (n, c, got) => {
  if (c) console.log('  ✓ ' + n);
  else { fails++; console.log('  ✗ ' + n + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};

(async () => {
  const at = async (now) => {
    const a = await app({ now });
    a.ui = vm.runInContext('ui', a.ctx);
    a.today = () => { const d = vm.runInContext('now', a.ctx); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-'); };
    a.months = () => [a.ui.period.y + '-' + (a.ui.period.m0 + 1), a.ui.stats.y + '-' + (a.ui.stats.m0 + 1)].join();
    return a;
  };

  console.log('the next morning');
  let a = await at('2026-12-24T23:00:00');
  ok('the same day: nothing to redraw', a.ctx.refreshToday() === false);
  a.setNow('2026-12-25T08:00:00');
  ok('a new day: redraw', a.ctx.refreshToday() === true);
  ok('today is the new day', a.today() === '2026-12-25', a.today());
  ok('the month shown is the same', a.months() === '2026-12,2026-12', a.months());
  ok('once is enough', a.ctx.refreshToday() === false);
  a.setNow('2027-01-25T08:00:00');
  ok('the same day number, a month later', a.ctx.refreshToday() === true && a.months() === '2027-1,2027-1', a.months());

  console.log('a new month');
  a = await at('2026-12-31T23:00:00');
  a.setNow('2027-01-01T08:00:00');
  ok('Home and Stats move on with it', a.ctx.refreshToday() === true && a.months() === '2027-1,2027-1', a.months());
  a = await at('2026-12-31T23:00:00');
  Object.assign(a.ui.period, { y: 2026, m0: 2 }); Object.assign(a.ui.stats, { y: 2026, m0: 2 });
  a.setNow('2027-01-01T08:00:00');
  ok('but not away from the March you were looking at', a.ctx.refreshToday() === true && a.months() === '2026-3,2026-3', a.months());

  console.log('while you’re typing');
  a = await at('2026-12-24T23:50:00');
  a.ctx.openTxSheet(null);
  const amount = a.last().body.all('input').find((x) => x.inputmode === 'decimal');
  amount.value = '12,50';
  a.setNow('2026-12-25T00:10:00');
  if (a.ctx.refreshToday()) a.ctx.render();
  ok('the sheet stays, with what you wrote', a.last().open && a.last().body.all('input').includes(amount) && amount.value === '12,50', amount.value);

  if (fails) { console.log('\n' + fails + ' failing'); process.exit(1); }
  console.log('\nall checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
