/* Files arrive as bytes, not as UTF-8. A CSV saved by Excel on Windows is
   Windows-1252, and reading it as UTF-8 turned every € and accented letter into �
   ("CAFFÈ" → "CAFF�"). Runs the real decodeFileBytes from js/app/. */
const vm = require('vm');
const src = require('./app-source').src;

function extract(name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('not found: ' + name);
  let depth = 0;
  for (let j = src.indexOf('{', start); j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(start, j + 1); }
  }
  throw new Error('unbalanced: ' + name);
}

const ctx = vm.createContext({ TextDecoder, Uint8Array });
vm.runInContext(extract('decodeFileBytes'), ctx);
const decode = (bytes) => ctx.decodeFileBytes(Uint8Array.from(bytes).buffer);

let fails = 0;
const ok = (label, cond, got) => {
  if (cond) console.log('  ✓ ' + label);
  else { fails++; console.log('  ✗ ' + label + (got !== undefined ? '  — got ' + JSON.stringify(got) : '')); }
};

const TEXT = 'Data;Descrizione;Importo\n03/01/2025;CAFFÈ PIÙ;-1.234,56 €';
const utf8 = [...Buffer.from(TEXT, 'utf8')];
// latin1 has no €; Windows-1252 puts it at 0x80
const euroAt = TEXT.indexOf('€');
const cp1252 = [...Buffer.from(TEXT.replace('€', '\u0000'), 'latin1')];
cp1252[Buffer.from(TEXT.slice(0, euroAt), 'latin1').length] = 0x80;

console.log('decodeFileBytes');
ok('plain UTF-8 is read as UTF-8', decode(utf8) === TEXT, decode(utf8));
ok('Windows-1252 (Excel on Windows) keeps È, Ù and €', decode(cp1252) === TEXT, decode(cp1252));
ok('no replacement characters from a 1252 file', !decode(cp1252).includes('�'));
ok('a UTF-8 byte-order mark is dropped',
  decode([0xEF, 0xBB, 0xBF, ...utf8]) === TEXT);
ok('UTF-16 LE with a BOM (Excel "Unicode text")',
  decode([0xFF, 0xFE, ...Buffer.from(TEXT, 'utf16le')]) === TEXT);
// Node 20 decodes 1252's 0x80–0x9F as control characters (Latin-1); the app mustn't care
const latin1Ctx = vm.createContext({ Uint8Array, TextDecoder: class {
  constructor(enc, opts) { this.d = new TextDecoder(enc === 'windows-1252' ? 'latin1' : enc, opts);
    this.latin1 = enc === 'windows-1252'; }
  decode(b) { return this.latin1 ? Buffer.from(b).toString('latin1') : this.d.decode(b); }
} });
vm.runInContext(extract('decodeFileBytes'), latin1Ctx);
const viaLatin1 = latin1Ctx.decodeFileBytes(Uint8Array.from(cp1252).buffer);
ok('…even where the engine decodes 1252 as Latin-1 (Node 20)', viaLatin1 === TEXT, viaLatin1);
ok('curly quotes and dashes from 1252', latin1Ctx.decodeFileBytes(Uint8Array.from([0x93, 0x61, 0x94, 0x20, 0x96]).buffer) === '“a” –');
ok('pure ASCII is unchanged', decode([...Buffer.from('a,b\n1,2')]) === 'a,b\n1,2');
ok('an empty file is an empty string', decode([]) === '');

console.log('\n' + (fails ? fails + ' FAILED' : 'all checks passed'));
process.exit(fails ? 1 : 0);
