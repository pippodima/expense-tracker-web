/* Encrypted backups (js/app/data/encryption.js), with the real Web Crypto: any size, files
   from earlier versions, and files that shouldn't open. */
const { app } = require('./app-world');

let fails = 0;
const ok = (n, c, got) => {
  if (c) console.log('  ✓ ' + n);
  else { fails++; console.log('  ✗ ' + n + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};

(async () => {
  const a = await app();
  const enc = async (text, pw) => JSON.parse(await a.ctx.encryptPayload(text, pw));
  const dec = (file, pw) => a.ctx.decryptPayload(file, pw);
  const refused = (p) => p.then(() => false, () => true);

  console.log('encrypted backups');
  const big = JSON.stringify({ x: 'è€'.repeat(400000) });        // 2 MB once encoded
  const there = await enc(big, 'password1').then((f) => dec(f, 'password1')).catch((e) => e.message);
  ok('a large backup survives the round trip', there === big, String(there).slice(0, 80));
  const file = await enc('{"n":1}', 'password1');
  ok('new files use 600,000 rounds', file.iterations === 600000, file.iterations);
  ok('and open with their password', await dec(file, 'password1') === '{"n":1}');
  ok('a wrong password is refused', await refused(dec(file, 'password2')));

  console.log('files from before');
  // Built as version 77 did: 250,000 rounds, whole buffer in one go
  const old = async (text, pw) => {
    const { subtle } = crypto, salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const base = await subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    const key = await subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' }, base,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    const b64 = (b) => Buffer.from(b).toString('base64');
    return { app: 'expense-tracker-encrypted', v: 1, kdf: 'PBKDF2-SHA256', iterations: 250000, salt: b64(salt), iv: b64(iv),
      data: b64(await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text))) };
  };
  const was = await old('{"città":"Forlì"}', 'breve1');
  ok('a file made with 250,000 rounds still opens', await dec(was, 'breve1').catch((e) => e.message) === '{"città":"Forlì"}');
  const { iterations, ...bare } = was;
  ok('so does one that doesn’t say', await dec(bare, 'breve1').catch((e) => e.message) === '{"città":"Forlì"}');
  const t = Date.now();
  ok('a file asking for a billion rounds is refused at once', await refused(dec({ ...file, iterations: 1e9 }, 'password1')) && Date.now() - t < 1000);
  ok('and so is one asking for ten', await refused(dec({ ...file, iterations: 10 }, 'password1')));

  console.log('choosing a password');
  const ask = (pw, twice) => {
    const got = a.ctx.askPassword('t', 'm', 'Go', twice);
    a.last().body.all('input').forEach((i) => { i.value = pw; });
    return a.press(a.last(), 'Go').then(() => (a.last().open ? 'refused' : got));
  };
  ok('seven characters are too few to protect a new file', await ask('sette77', true) === 'refused');
  ok('eight are enough', await ask('ottootto', true) === 'ottootto');
  ok('a short one still opens an old file', await ask('breve1', false) === 'breve1');

  if (fails) { console.log('\n' + fails + ' failing'); process.exit(1); }
  console.log('\nall checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
