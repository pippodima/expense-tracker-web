/* "Looks like a trip": days spent in places you don't usually go to. It has to read years of
   expenses at once every time you open Trips, so it also counts how much work that is. */
const { app } = require('./app-world');

let fails = 0;
const ok = (n, c, got) => {
  if (c) console.log('  ✓ ' + n);
  else { fails++; console.log('  ✗ ' + n + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};
const day = (n) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10);      // n days after January 1

(async () => {
  const a = await app({ now: '2026-12-15T12:00:00' });
  let id = 0;
  const spend = (n, note, amount = 10) => ({ id: 'x' + (++id), date: day(n), type: 'expense', amount, note, accountId: 'a' });
  const find = (txs, meta = {}) => { a.DB.state.transactions = txs; Object.assign(a.DB.state.meta, { trips: [], tripsDismissed: [] }, meta); return a.ctx.detectTrips(); };

  // Every day at the same two places, but for a holiday from day 200 to 203
  const home = [];
  for (let n = 0; n < 300; n++) if (n < 200 || n > 203) home.push(spend(n, 'ESSELUNGA'), spend(n, 'TABACCHI'));
  const away = [spend(200, 'KIOSK LISBOA', 8), spend(201, 'PASTELARIA', 4.5), spend(201, 'TRAM 28', 3), spend(203, 'MIRADOURO', 20)];

  console.log('a holiday');
  let got = find([...away, ...home]);
  ok('four days in new places are proposed', got.length === 1 && got[0].from === day(200) && got[0].to === day(203), got);
  ok('with what they cost, and where', got.length === 1 && got[0].spent === 35.5 && got[0].count === 4 && got[0].places.join() === 'KIOSK,PASTELARIA,TRAM', got[0]);
  ok('a day at home in between doesn’t break it', (got = find([...home, ...away, spend(202, 'ESSELUNGA')])).length === 1 && got[0].count === 5, got);
  ok('not if you said no', find([...home, ...away], { tripsDismissed: [day(200) + '_' + day(203)] }).length === 0);
  ok('nor if it’s already a trip', find([...home, ...away], { trips: [{ id: 't', from: day(203), to: day(210) }] }).length === 0);

  console.log('places you know');
  const before = (days) => find([...home, ...away, ...away.map((t) => spend(200 - days, t.note))]).filter((s) => s.from === day(200));
  ok('there 120 days before the first day: not new', before(119).length === 0, before(119));
  // The last day of the holiday is 203: from there these are 121 to 124 days back
  const back = find([...home, ...away, ...away.map((t) => spend(Math.round((Date.parse(t.date) - Date.UTC(2026, 0, 1)) / 864e5) - 121, t.note))]);
  ok('121 days before: new again', back.some((s) => s.from === day(200) && s.to === day(203)), back);
  const edge = find([...home, ...away, ...away.map((t) => spend(Math.round((Date.parse(t.date) - Date.UTC(2026, 0, 1)) / 864e5) - 120, t.note))]);
  ok('exactly 120: still known', !edge.some((s) => s.from === day(200)), edge);

  console.log('years of expenses');
  const many = [];
  for (let n = 0; n < 3000; n++) many.push(spend(n - 2800, ['ESSELUNGA', 'TABACCHI', 'EDICOLA'][n % 3]), spend(n - 2800, 'NEGOZIO' + n));
  const real = a.ctx.merchantKey;
  let calls = 0;
  a.ctx.merchantKey = (note) => { calls++; return real(note); };
  find([...many, ...away]);
  ok('each one is read once', calls <= many.length + away.length, calls);

  if (fails) { console.log('\n' + fails + ' failing'); process.exit(1); }
  console.log('\nall checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
