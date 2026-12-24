/* Password-encrypted backups (Web Crypto). */
'use strict';

/* ======================= Encrypted backups =======================
   AES-GCM with a PBKDF2-derived key (WebCrypto, no dependencies). The
   password never leaves the device and is never stored — lose it and the
   file is unrecoverable, which the UI says plainly before exporting. */

const ENC_MAGIC = 'expense-tracker-encrypted';
const ENC_ITERATIONS = 600000;             // what new files use; each file says its own

/** Base64 of any amount of bytes. In blocks: passing them all to one call overflows the
    stack on a backup of a few hundred transactions. */
function b64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(password, salt, iterations) {
  const base = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function encryptPayload(text, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, ENC_ITERATIONS);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key,
    new TextEncoder().encode(text));
  return JSON.stringify({
    app: ENC_MAGIC, v: 1, kdf: 'PBKDF2-SHA256', iterations: ENC_ITERATIONS,
    salt: b64(salt), iv: b64(iv), data: b64(ct)
  }, null, 2);
}

async function decryptPayload(obj, password) {
  // Up to version 77 every file used 250,000. The limits keep a made-up file from
  // freezing the phone, or from passing off a weak key as a real backup.
  const rounds = obj.iterations === undefined ? 250000 : obj.iterations;
  if (!(rounds >= 100000 && rounds <= 5000000)) throw new Error('unexpected iterations');
  const key = await deriveKey(password, unb64(obj.salt), rounds);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: unb64(obj.iv) }, key, unb64(obj.data));
  return new TextDecoder().decode(plain);
}

function askPassword(title, message, confirmLabel, needsTwice) {
  return new Promise((resolve) => {
    openSheet(title, (body, api) => {
      const p1 = el('input', { type: 'password', placeholder: tr('Password'),
        autocomplete: 'new-password' });
      const p2 = el('input', { type: 'password', placeholder: tr('Repeat password'),
        autocomplete: 'new-password' });
      let done = false;
      body.append(
        el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:14px', text: message }),
        el('div', { class: 'field' }, [el('label', { text: tr('Password') }), p1]),
        needsTwice ? el('div', { class: 'field' }, [el('label', { text: tr('Repeat') }), p2]) : '',
        el('button', { class: 'btn block primary', text: confirmLabel, onclick: () => {
          if (!p1.value) return toast(tr('Enter a password'));
          if (needsTwice && p1.value !== p2.value) return toast(tr('Passwords don’t match'));
          if (needsTwice && p1.value.length < 8) return toast(tr('Use at least 8 characters'));
          done = true; const v = p1.value; api.close(); resolve(v);
        } })
      );
      const origClose = api.close;
      api.close = () => { origClose(); if (!done) resolve(null); };
      setTimeout(() => p1.focus(), 320);
    });
  });
}

async function exportEncrypted() {
  const pw = await askPassword(tr('Encrypted backup'),
    tr('The file is scrambled with this password. It is never stored anywhere — if you forget ' +
    'it, the backup cannot be opened by anyone, including you.'), tr('Encrypt & export'), true);
  if (!pw) return;
  try {
    const enc = await encryptPayload(JSON.stringify(buildBackupPayload()), pw);
    const how = await U.saveFile(exportName('expense-tracker-encrypted', 'json'),
      enc, 'application/json');
    if (how === 'cancelled') return;
    await DB.setNote('lastBackup', Date.now());
    await DB.setNote('changesSinceBackup', 0);
    await DB.setNote('backupSnoozeUntil', 0);
    toast(tr('Encrypted backup exported ✓'));
    render();
  } catch (e) {
    console.warn(e); toast(tr('Encryption failed'));
  }
}
