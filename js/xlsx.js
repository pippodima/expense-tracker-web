/* Reading Excel workbooks (.xlsx), with no library.

   An .xlsx is a zip of XML files. This reads the zip's central directory, inflates
   the entries it needs with the browser's own DecompressionStream('deflate-raw')
   (Safari / iOS 16.4+), and pulls the cells out of the sheet XML:
     xl/workbook.xml (+ its rels)  sheet names, in tab order, and the 1904 date flag
     xl/sharedStrings.xml          the text most cells point at
     xl/styles.xml                 which cells are formatted as dates
     xl/worksheets/sheetN.xml      the cells
   Cell values are the ones the file stores. A formula's last computed value is
   stored next to it, so nothing needs evaluating; and a number keeps its cents
   whatever the cell's display format.

   XML is read with small regular expressions rather than DOMParser: the shapes in
   these files are fixed and flat, and it lets the same code run in the tests (Node
   has no DOMParser).

     XLSX.read(arrayBuffer) → { sheets: [{ name, rows, numbers, formulas }] }
       rows      — dense 2D array: a number, a string, or '' for an empty cell.
                   Date-formatted cells come out as 'YYYY-MM-DD'.
       numbers   — how many numeric cells the sheet has
       formulas  — how many of them are formulas
   Throws an Error whose `code` is 'not-zip', 'not-xlsx' or 'no-inflate'. */
'use strict';

const XLSX = (() => {
  const fail = (code, msg) => Object.assign(new Error(msg), { code });

  /* ---------------- zip ---------------- */
  function zipEntries(buf) {
    const dv = new DataView(buf);
    const u8 = new Uint8Array(buf);
    if (buf.byteLength < 22 || dv.getUint32(0, true) !== 0x04034b50) throw fail('not-zip', 'Not a zip file');
    // End of central directory: the last 22+ bytes, after an optional comment
    let eocd = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 22 - 65535); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw fail('not-zip', 'Zip directory not found');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const names = new TextDecoder();
    const out = new Map();
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw fail('not-zip', 'Broken zip directory');
      const method = dv.getUint16(p + 10, true);
      const size = dv.getUint32(p + 20, true);
      const nameLen = dv.getUint16(p + 28, true);
      const extraLen = dv.getUint16(p + 30, true);
      const commentLen = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      const name = names.decode(u8.subarray(p + 46, p + 46 + nameLen));
      // The local header repeats the name and has its own extra field
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      out.set(name, { method, data: u8.subarray(start, start + size) });
      p += 46 + nameLen + extraLen + commentLen;
    }
    return out;
  }

  async function inflate(entry) {
    if (entry.method === 0) return entry.data;
    if (entry.method !== 8) throw fail('not-xlsx', 'Unsupported zip compression');
    if (typeof DecompressionStream === 'undefined') throw fail('no-inflate', 'No DecompressionStream');
    const stream = new Blob([entry.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  /* ---------------- xml ---------------- */
  const decodeXml = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k === 'amp') return '&';
    if (k === 'lt') return '<';
    if (k === 'gt') return '>';
    if (k === 'quot') return '"';
    if (k === 'apos') return "'";
    return String.fromCodePoint(k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10));
  });

  function attrs(s) {
    const out = {};
    for (const m of String(s || '').matchAll(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
      out[m[1]] = decodeXml(m[3] != null ? m[3] : m[4]);
    }
    return out;
  }

  /** Every <tag …>…</tag> or <tag …/>, namespace prefix or not: [{ attrs, inner }]. */
  function elements(xml, tag) {
    const re = new RegExp('<(?:[\\w]+:)?' + tag + '\\b([^>]*?)(?:/>|>([\\s\\S]*?)</(?:[\\w]+:)?' + tag + '>)', 'g');
    return [...String(xml).matchAll(re)].map((m) => ({ attrs: attrs(m[1]), inner: m[2] || '' }));
  }

  /** The text of a string item: its <t> runs, without phonetic guides. */
  const textOf = (inner) => elements(inner.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, ''), 't')
    .map((t) => decodeXml(t.inner)).join('');

  /* ---------------- dates ---------------- */
  const BUILTIN_DATES = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34,
    35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
  /** Does a number format show a date? Quoted text, [colour]/[$€] and \x escapes
      don't count, so "#,##0[$ €]" is a number and "mmm 'yy" a date. */
  function isDateFormat(code) {
    const bare = String(code).replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '').replace(/\\./g, '');
    return /[dmyhs]/i.test(bare) && !/^general$/i.test(bare.trim());
  }
  function isoFromSerial(serial, date1904) {
    const base = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
    const d = new Date(base + Math.round(serial * 86400) * 1000);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' +
      String(d.getUTCDate()).padStart(2, '0');
  }

  /* ---------------- cells ---------------- */
  function colIndex(ref) {
    const m = /^([A-Z]+)/i.exec(ref || '');
    if (!m) return -1;
    let n = 0;
    for (const ch of m[1].toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64;
    return n - 1;
  }

  /** One sheet's XML → { rows, numbers, formulas }. */
  function parseSheet(xml, strings, dateStyles, date1904) {
    const rows = [];
    let numbers = 0, formulas = 0, rowNo = -1;
    const data = (/<(?:\w+:)?sheetData\b[^>]*>([\s\S]*?)<\/(?:\w+:)?sheetData>/.exec(xml) || [])[1] || '';
    for (const row of elements(data, 'row')) {
      rowNo = row.attrs.r ? Number(row.attrs.r) - 1 : rowNo + 1;
      const cells = [];
      let col = -1;
      for (const c of elements(row.inner, 'c')) {
        col = c.attrs.r ? colIndex(c.attrs.r) : col + 1;
        const t = c.attrs.t || 'n';
        const hasF = /<(?:\w+:)?f\b/.test(c.inner);
        const v = (/<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/.exec(c.inner) || [])[1];
        let value = '';
        if (t === 's') value = v != null ? strings[Number(v)] || '' : '';
        else if (t === 'inlineStr') value = textOf((/<(?:\w+:)?is>([\s\S]*?)<\/(?:\w+:)?is>/.exec(c.inner) || [])[1] || '');
        else if (t === 'str') value = v != null ? decodeXml(v) : '';
        else if (t === 'b') value = v === '1' ? 'TRUE' : v === '0' ? 'FALSE' : '';
        else if (t === 'e') value = '';
        else if (v != null && v !== '' && isFinite(Number(v))) {
          const n = Number(v);
          value = dateStyles.has(Number(c.attrs.s || 0)) ? isoFromSerial(n, date1904) : n;
          numbers++;
          if (hasF) formulas++;
        }
        cells[col] = value;
      }
      rows[rowNo] = cells;
    }
    // rows is sparse (rows[3] set before rows[0]): a plain loop, since map() skips holes
    let width = 0;
    for (let i = 0; i < rows.length; i++) if (rows[i] && rows[i].length > width) width = rows[i].length;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i] || [];
      rows[i] = Array.from({ length: width }, (_, j) => (r[j] === undefined ? '' : r[j]));
    }
    return { rows, numbers, formulas };
  }

  /* ---------------- workbook ---------------- */
  async function read(buf) {
    const zip = zipEntries(buf);
    const text = async (name) => {
      const e = zip.get(name);
      return e ? new TextDecoder().decode(await inflate(e)) : null;
    };
    const wb = await text('xl/workbook.xml');
    if (wb == null) throw fail('not-xlsx', 'No workbook in that zip');
    const date1904 = elements(wb, 'workbookPr').some((w) => /^(1|true)$/i.test(w.attrs.date1904 || ''));

    const rels = new Map(elements(await text('xl/_rels/workbook.xml.rels') || '', 'Relationship')
      .map((r) => [r.attrs.Id, r.attrs.Target]));
    const strings = elements(await text('xl/sharedStrings.xml') || '', 'si').map((s) => textOf(s.inner));

    const styles = await text('xl/styles.xml') || '';
    const custom = new Map(elements(styles, 'numFmt').map((f) => [Number(f.attrs.numFmtId), f.attrs.formatCode]));
    const xfs = elements((/<(?:\w+:)?cellXfs\b[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/.exec(styles) || [])[1] || '', 'xf');
    const dateStyles = new Set();
    xfs.forEach((xf, i) => {
      const id = Number(xf.attrs.numFmtId || 0);
      if (BUILTIN_DATES.has(id) || (custom.has(id) && isDateFormat(custom.get(id)))) dateStyles.add(i);
    });

    const sheets = [];
    for (const s of elements(wb, 'sheet')) {
      const rid = Object.keys(s.attrs).find((k) => /(^|:)id$/.test(k));
      let target = rels.get(s.attrs[rid]);
      if (!target) continue;
      target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
      const xml = await text(target);
      if (xml == null) continue;                    // a chart sheet or a missing part
      sheets.push(Object.assign({ name: s.attrs.name || 'Sheet' + (sheets.length + 1) },
        parseSheet(xml, strings, dateStyles, date1904)));
    }
    return { sheets };
  }

  return { read, zipEntries, parseSheet, isDateFormat, isoFromSerial, colIndex, decodeXml };
})();
