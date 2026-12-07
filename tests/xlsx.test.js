/* The .xlsx reader (js/xlsx.js) on a workbook built here, byte by byte: a real zip
   (deflated and stored entries), shared strings with an entity, rich text and a
   phonetic guide, an inline string, date-formatted month headers, numbers with
   cents, formulas, a namespaced sheet, and the 1904 date system. Then the workbook
   goes through Detect.detectWorkbookGrid as the yearly-sheet import reads it. */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const zlib = require('zlib');
const ROOT = path.resolve(__dirname, '..');

const ctx = vm.createContext({ Intl, Date, Math, Number, String, Array, Object, Map, Set, JSON,
  DataView, Uint8Array, TextDecoder, Blob, Response, DecompressionStream, isFinite });
vm.runInContext(['util.js', 'csv.js', 'detect.js', 'xlsx.js'].map((f) =>
  fs.readFileSync(path.join(ROOT, 'js', f), 'utf8')).join('\n') +
  '\nglobalThis.XLSX = XLSX; globalThis.Detect = Detect;', ctx);
const { XLSX, Detect } = ctx;

let fails = 0;
const ok = (label, cond, got) => {
  if (cond) console.log('  ✓ ' + label);
  else { fails++; console.log('  ✗ ' + label + (got !== undefined ? '  — got ' + JSON.stringify(got) : '')); }
};

/* ---------------- a zip writer, just enough ---------------- */
function zip(files) {
  const crc = zlib.crc32 || (() => 0);
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, text, store] of files) {
    const raw = Buffer.from(text, 'utf8');
    const data = store ? raw : zlib.deflateRawSync(raw);
    const nm = Buffer.from(name, 'utf8');
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4);
    head.writeUInt16LE(store ? 0 : 8, 8); head.writeUInt32LE(crc(raw) >>> 0, 14);
    head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22);
    head.writeUInt16LE(nm.length, 26);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(store ? 0 : 8, 10); cen.writeUInt32LE(crc(raw) >>> 0, 16);
    cen.writeUInt32LE(data.length, 20); cen.writeUInt32LE(raw.length, 24);
    cen.writeUInt16LE(nm.length, 28); cen.writeUInt32LE(offset, 42);
    locals.push(head, nm, data);
    centrals.push(cen, nm);
    offset += 30 + nm.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  const buf = Buffer.concat([...locals, cd, end]);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

/* ---------------- the workbook ---------------- */
const serial = (m) => (Date.UTC(2000, m, 1) - Date.UTC(1899, 11, 30)) / 86400000;
const col = (i) => String.fromCharCode(65 + i);
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
// Shared strings: 0 Uscite, 1 Casa, 2 Totali mensili:, 3 Affitto, 4 Bar & caffè (entity),
// 5 Spesa (rich text + phonetic), 6 Saldo iniziale:, 7 Entrate, 8 Salario, 9 Riepilogo, 10 Uscite totali
const SST = `<sst ${NS}><si><t>Uscite</t></si><si><t>Casa</t></si><si><t>Totali mensili:</t></si>` +
  '<si><t>Affitto</t></si><si><t>Bar &amp; caff&#232;</t></si>' +
  '<si><r><rPr><b/></rPr><t>Spe</t></r><r><t xml:space="preserve">sa</t></r><rPh sb="0" eb="1"><t>XX</t></rPh></si>' +
  '<si><t>Saldo iniziale:</t></si><si><t>Entrate</t></si><si><t>Salario</t></si><si><t>Riepilogo</t></si><si><t>Uscite totali</t></si></sst>';
const STYLES = `<styleSheet ${NS}><numFmts count="2"><numFmt numFmtId="165" formatCode="mmm&quot; '&quot;yy"/>` +
  '<numFmt numFmtId="166" formatCode="#,##0[$ €]"/></numFmts>' +
  '<cellStyleXfs count="1"><xf numFmtId="14"/></cellStyleXfs>' +   // a date style that is NOT a cell style
  '<cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="165" applyNumberFormat="1"/><xf numFmtId="166"><alignment/></xf></cellXfs></styleSheet>';
const header = (r, s, f) => `<row r="${r}"><c r="C${r}" t="s"><v>${s}</v></c>` +
  Array.from({ length: 12 }, (_, m) => `<c r="${col(3 + m)}${r}" s="1">${f ? '<f>Uscite!D2</f>' : ''}<v>${serial(m)}</v></c>`).join('') + '</row>';
const vals = (r, list, f) => list.map((v, m) => (v == null ? '' :
  `<c r="${col(3 + m)}${r}" s="2">${f ? '<f>SUM(D1:D2)</f>' : ''}<v>${v}</v></c>`)).join('');
const uscite = `<worksheet ${NS}><sheetData>` + header(2, 0) +
  `<row r="3"><c r="A3" t="s"><v>1</v></c><c r="C3" t="s"><v>2</v></c>${vals(3, [662.92, 662.92], true)}</row>` +
  `<row r="4"><c r="C4" t="s"><v>3</v></c>${vals(4, [650.42, 650.42])}</row>` +
  `<row r="5"><c r="C5" t="s"><v>4</v></c>${vals(5, [12.5, 12.5])}</row>` +
  `<row r="6"><c r="C6" t="inlineStr"><is><t>Gas &lt;casa&gt;</t></is></c>${vals(6, [null, 41.07])}</row>` +
  `<row r="7"><c r="C7" t="s"><v>5</v></c>${vals(7, [154.45])}</row>` +
  '</sheetData></worksheet>';
// Namespaced (x:) like some generators write it, and with rows/cells lacking r=
const entrate = '<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData>' +
  '<x:row r="2"><x:c r="C2" t="s"><x:v>7</x:v></x:c>' +
  Array.from({ length: 12 }, (_, m) => `<x:c s="1"><x:v>${serial(m)}</x:v></x:c>`).join('') + '</x:row>' +
  '<x:row><x:c r="C3" t="s"><x:v>8</x:v></x:c><x:c r="D3"><x:v>1771.84</x:v></x:c><x:c r="E3" t="str"><x:f>D3</x:f><x:v>n/a</x:v></x:c></x:row>' +
  '</x:sheetData></x:worksheet>';
const config = `<worksheet ${NS}><sheetData><row r="13"><c r="B13" t="s"><v>6</v></c><c r="C13"><v>20643</v></c>` +
  '<c r="D13" t="b"><v>1</v></c><c r="E13" t="e"><v>#REF!</v></c></row></sheetData></worksheet>';
const riepilogo = `<worksheet ${NS}><sheetData><row r="1"><c r="C1" t="s"><v>9</v></c></row>` + header(2, 9, true) +   // every number a formula: it restates the other sheets
  `<row r="3"><c r="C3" t="s"><v>10</v></c>${vals(3, [675.42, 1325.84], true)}</row>` +
  `<row r="4"><c r="C4" t="s"><v>8</v></c>${vals(4, [1771.84, 0], true)}</row></sheetData></worksheet>`;
const WORKBOOK = `<workbook ${NS}><workbookPr/><sheets>` +
  '<sheet name="Configurazione" sheetId="1" r:id="rId1"/><sheet name="Uscite" sheetId="2" r:id="rId2"/>' +
  '<sheet name="Entrate" sheetId="3" r:id="rId3"/><sheet r:id="rId4" name="Riepilogo" sheetId="4"/></sheets></workbook>';
const RELS = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="ws" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="ws" Target="worksheets/sheet2.xml"/>' +
  '<Relationship Id="rId3" Type="ws" Target="/xl/worksheets/sheet3.xml"/><Relationship Id="rId4" Type="ws" Target="worksheets/sheet4.xml"/>' +
  '<Relationship Id="rId9" Type="styles" Target="styles.xml"/></Relationships>';
const files = [['[Content_Types].xml', '<Types/>'], ['xl/workbook.xml', WORKBOOK],
  ['xl/_rels/workbook.xml.rels', RELS], ['xl/sharedStrings.xml', SST], ['xl/styles.xml', STYLES, true],
  ['xl/worksheets/sheet1.xml', config], ['xl/worksheets/sheet2.xml', uscite],
  ['xl/worksheets/sheet3.xml', entrate, true], ['xl/worksheets/sheet4.xml', riepilogo]];

(async () => {
  console.log('number formats and dates');
  ok('"mmm \'yy" is a date', XLSX.isDateFormat('mmm" \'"yy') && XLSX.isDateFormat('dd/mm/yyyy'));
  ok('euro and percent formats are numbers', !XLSX.isDateFormat('#,##0[$ €]') && !XLSX.isDateFormat('0.00%') &&
    !XLSX.isDateFormat('"$"#,##0') && !XLSX.isDateFormat('General'));
  ok('serial → ISO, both date systems', XLSX.isoFromSerial(36526) === '2000-01-01' &&
    XLSX.isoFromSerial(0, true) === '1904-01-01' && XLSX.isoFromSerial(45658.75) === '2025-01-01');
  ok('column letters', XLSX.colIndex('A1') === 0 && XLSX.colIndex('Z9') === 25 && XLSX.colIndex('AB3') === 27);

  console.log('reading the workbook');
  const wb = await XLSX.read(zip(files));
  ok('sheets in tab order, by name', wb.sheets.map((s) => s.name).join() === 'Configurazione,Uscite,Entrate,Riepilogo');
  const U = wb.sheets[1].rows;
  ok('month headers formatted as dates come out as dates', U[1][3] === '2000-01-01' && U[1][14] === '2000-12-01', U[1].slice(3, 5));
  ok('numbers keep their cents, whatever the display format', U[3][3] === 650.42 && U[6][3] === 154.45);
  ok('shared strings, with entities decoded', U[3][2] === 'Affitto' && U[4][2] === 'Bar & caffè');
  ok('rich text joined, phonetic guide dropped', U[6][2] === 'Spesa', U[6][2]);
  ok('inline strings', U[5][2] === 'Gas <casa>');
  ok('rows are dense, empty cells are \'\'', U[0].length === U[3].length && U[3][1] === '' && U[5][3] === '');
  ok('formulas counted among the numbers', wb.sheets[1].numbers === 12 + 8 && wb.sheets[1].formulas === 2,
    [wb.sheets[1].numbers, wb.sheets[1].formulas]);
  const E = wb.sheets[2].rows;
  ok('namespaced XML and cells without a reference', E[1][2] === 'Entrate' && E[1][3] === '2000-01-01' &&
    E[2][2] === 'Salario' && E[2][3] === 1771.84, E[2]);
  ok('a formula\'s text result is text', E[2][4] === 'n/a');
  const C = wb.sheets[0].rows;
  ok('booleans and errors', C[12][3] === 'TRUE' && C[12][4] === '');
  ok('a stored (uncompressed) part reads too', wb.sheets[2].rows.length === 3);

  console.log('the 1904 date system');
  {
    const wb04 = await XLSX.read(zip(files.map((f) => (f[0] === 'xl/workbook.xml'
      ? [f[0], f[1].replace('<workbookPr/>', '<workbookPr date1904="1"/>')] : f))));
    ok('dates shift by 1462 days', wb04.sheets[1].rows[1][3] === '2004-01-02');
  }

  console.log('as a yearly sheet');
  {
    const g = Detect.detectWorkbookGrid(wb.sheets, 'Budget annuale 2025.xlsx');
    ok('Uscite and Entrate are imported', g.sections.map((s) => s.title + ':' + s.type).join() === 'Uscite:expense,Entrate:income',
      g.sections.map((s) => s.title + ':' + s.type));
    ok('the others are left out, saying why', JSON.stringify(g.skipped) ===
      '[{"name":"Configurazione","why":"no grid"},{"name":"Riepilogo","why":"summary"}]', g.skipped);
    ok('the year from the file name; the starting balance from another sheet',
      g.year === 2025 && g.yearFrom === 'file name' && g.startingBalance === 20643);
    const ls = g.sections[0].lines;
    ok('lines, groups, exact amounts', ls.map((l) => l.group + '/' + l.name).join() ===
      'Casa/Affitto,Casa/Bar & caffè,Casa/Gas <casa>,Casa/Spesa' && ls[0].values[1] === 650.42 && ls[2].values[1] === 41.07,
      ls.map((l) => l.group + '/' + l.name));
    const noName = Detect.detectWorkbookGrid(wb.sheets, 'export.xlsx');
    ok('no year in the name: the user picks (the headers say 2000)', noName.year === null);
    ok('a workbook without a grid', Detect.detectWorkbookGrid([wb.sheets[0]], 'x.xlsx') === null);
  }

  console.log('files that aren\'t workbooks');
  const code = async (buf) => { try { await XLSX.read(buf); return 'read'; } catch (e) { return e.code; } };
  ok('text is not a zip', await code(new TextEncoder().encode(';;Uscite;gen').buffer) === 'not-zip');
  ok('a zip without a workbook', await code(zip([['content.xml', '<office/>']])) === 'not-xlsx');

  if (fails) { console.log('\n' + fails + ' failed'); process.exit(1); }
  console.log('\nall checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
