// Skladá testovacie XLSX súbory po bajtoch, aby sa dal pokryť aj zriedkavý a zámerne poškodený obsah.
//
//   node tests/fixtures/make-xlsx.js     prepíše súbory v tests/fixtures/xlsx/ okrem libreoffice*
//
// Súbory libreoffice*.xlsx a libreoffice.xls uložil skutočný LibreOffice
// cez tests/fixtures/xlsx/make-libreoffice.py.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const OUT = path.join(__dirname, 'xlsx');

// files: [{name, data, method = 8, descriptor, flags = 0, declaredSize, declaredMethod, crc}]
// declared* a crc prepíšu údaj v hlavičkách, dáta zostanú správne.
function zip(files, { comment = '' } = {}) {
  const locals = [];
  const directory = [];
  let offset = 0;
  for (const file of files) {
    const data = Buffer.from(file.data);
    const method = file.method ?? 8;
    const packed = method === 8 ? zlib.deflateRawSync(data) : data;
    const crc = file.crc ?? zlib.crc32(data);
    const size = file.declaredSize ?? data.length;
    const flags = (file.flags ?? 0) | (file.descriptor ? 8 : 0);
    const name = Buffer.from(file.name);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(file.declaredMethod ?? method, 8);
    if (!file.descriptor) {
      local.writeUInt32LE(crc, 14);
      local.writeUInt32LE(packed.length, 18);
      local.writeUInt32LE(size, 22);
    }
    local.writeUInt16LE(name.length, 26);
    const parts = [local, name, packed];
    if (file.descriptor) {
      const tail = Buffer.alloc(16);
      tail.writeUInt32LE(0x08074b50, 0);
      tail.writeUInt32LE(crc, 4);
      tail.writeUInt32LE(packed.length, 8);
      tail.writeUInt32LE(size, 12);
      parts.push(tail);
    }

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(file.declaredMethod ?? method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(size, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    directory.push(central, name);
    locals.push(...parts);
    offset += parts.reduce((sum, part) => sum + part.length, 0);
  }
  const central = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(Buffer.byteLength(comment), 20);
  return Buffer.concat([...locals, central, end, Buffer.from(comment)]);
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const escapeXml = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const worksheet = (rows) => `${HEAD}<worksheet ${MAIN}><sheetData>${rows}</sheetData></worksheet>`;
const sst = (items) => `${HEAD}<sst ${MAIN}>${items}</sst>`;

// Štýly: custom = {id: formát}, xfs = numFmtId podľa indexu štýlu bunky.
const styles = (custom, xfs) => `${HEAD}<styleSheet ${MAIN}><numFmts>${
  Object.entries(custom).map(([id, code]) => `<numFmt numFmtId="${id}" formatCode="${escapeXml(code)}"/>`).join('')
}</numFmts><cellStyleXfs><xf numFmtId="14"/><xf numFmtId="14"/></cellStyleXfs><cellXfs>${
  xfs.map((id) => `<xf numFmtId="${id}" applyNumberFormat="1"/>`).join('')
}</cellXfs><dxfs><dxf><numFmt numFmtId="164" formatCode="yyyy"/></dxf></dxfs></styleSheet>`;

// Časti minimálneho zošita. sheets: [{name, xml, state, type}] alebo priamo text <row>…</row>.
function bookParts(sheets, { strings, style, workbookPr = '' } = {}) {
  const list = [].concat(sheets).map((s, i) => (typeof s === 'string' ? { name: `Hárok${i + 1}`, xml: worksheet(s) } : s));
  const rels = list.map((s, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/${s.type ?? 'worksheet'}" Target="worksheets/sheet${i + 1}.xml"/>`);
  if (strings !== undefined) rels.push(`<Relationship Id="rId90" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/>`);
  if (style !== undefined) rels.push(`<Relationship Id="rId91" Type="${REL}/styles" Target="styles.xml"/>`);
  const parts = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
    'xl/workbook.xml': `${HEAD}<workbook ${MAIN} xmlns:r="${REL}">${workbookPr}<sheets>${
      list.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}"${s.state ? ` state="${s.state}"` : ''} r:id="rId${i + 1}"/>`).join('')
    }</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`,
  };
  list.forEach((s, i) => { parts[`xl/worksheets/sheet${i + 1}.xml`] = s.xml; });
  if (strings !== undefined) parts['xl/sharedStrings.xml'] = strings;
  if (style !== undefined) parts['xl/styles.xml'] = style;
  return parts;
}

// each(name) vráti voľby zip() pre danú časť, napr. {method: 0}.
const zipParts = (parts, each = () => ({}), options) => zip(
  Object.entries(parts).map(([name, data]) => ({ name, data, ...each(name) })), options);

const book = (sheets, options) => zipParts(bookParts(sheets, options));

// ---------- súbory na disku ----------

function typy() {
  const style = styles(
    { 164: '#,##0.00\\ "Sk (dnes)"', 165: '[$-41B]d. mmmm yyyy', 166: '[Red]0.0;[Blue]-0.0', 167: '[h]:mm' },
    [0, 164, 10, 14, 165, 166, 167]);
  const strings = sst('<si><t>Krajina</t></si>'
    + '<si><r><rPr><b/></rPr><t xml:space="preserve">Ľubo </t></r><r><t>&amp; Žofia</t></r></si>'
    + '<si><t>東京</t><rPh sb="0" eb="2"><t>トウキョウ</t></rPh><phoneticPr fontId="1"/></si>'
    + '<si><t>1 234,56</t></si>');
  const rows = '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><r><t>Su</t></r><r><t>ma</t></r></is></c></row>'
    + '<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" s="1"><v>1234.5</v></c><c r="C2" s="2"><v>0.125</v></c></row>'
    + '<row r="3"><c r="A3" t="s"><v>2</v></c><c r="B3" s="3"><v>45292</v></c><c r="C3" s="4"><v>45292.5</v></c><c r="D3" s="6"><v>0.25</v></c></row>'
    + '<row r="5"><c r="A5" t="s"><v>3</v></c><c r="B5" t="b"><v>1</v></c><c r="C5" t="e"><v>#DIV/0!</v></c><c r="D5" s="5"><v>-7.5</v></c></row>'
    + '<row r="6"><c r="A6"><f>B2*2</f><v>2469</v></c><c r="B6"><f>SUM(B2:B3)</f></c><c r="C6"><f>C2</f><v></v></c>'
    + '<c r="D6" t="str"><f>A1&amp;"x"</f><v>Krajinax</v></c><c r="E6" t="str"><f>""</f><v></v></c><c r="F6"><v>2.9999999999999996</v></c></row>'
    + '<row r="7" spans="1:3"><c r="A7" s="1"/></row>';
  return bookParts([
    { name: 'Dáta & <čísla>', xml: worksheet(rows) },
    { name: 'Tajný', state: 'hidden', xml: worksheet('<row r="1"><c r="A1"><v>7</v></c></row>') },
    { name: 'Graf', type: 'chartsheet', xml: `${HEAD}<chartsheet ${MAIN}/>` },
    { name: 'Veľmi tajný', state: 'veryHidden', xml: worksheet('') },
  ], { strings, style });
}

// Zložený dokument s hlavičkou a jedným sektorom adresára; obsah prúdov čítač nečíta.
function ole(streams) {
  const out = Buffer.alloc(1024);
  Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]).copy(out);
  streams.forEach((name, i) => {
    out.write(name, 512 + 128 * i, 'utf16le');
    out.writeUInt16LE((name.length + 1) * 2, 512 + 128 * i + 64);
  });
  return out;
}

function fixtures() {
  const types = typy();
  const good = zipParts(types);
  // Jedna zmenená číslica: archív aj XML zostanú čitateľné, prezradí to len kontrolný súčet.
  const broken = zipParts(types, () => ({ method: 0 }));
  broken[broken.indexOf('1234.5')] = 0x39;
  return {
    'typy.xlsx': good,
    'typy-metoda0.xlsx': zipParts(types, () => ({ method: 0 })),
    'typy-descriptor.xlsx': zipParts(types, () => ({ descriptor: true })),
    'orezany.xlsx': good.subarray(0, Math.floor(good.length * 0.7)),
    'poskodeny.xlsx': broken,
    'hlavicka.xls': ole(['Root Entry', 'Workbook']),
    'hlavicka-sifrovany.xlsx': ole(['Root Entry', 'EncryptionInfo', 'EncryptedPackage']),
    'dokument.docx': zip([{ name: '[Content_Types].xml', data: '<Types/>' }, { name: 'word/document.xml', data: '<document/>' }]),
  };
}

module.exports = { zip, zipParts, book, bookParts, worksheet, sst, styles, ole, MAIN, REL, HEAD };

if (require.main === module) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [name, data] of Object.entries(fixtures())) {
    fs.writeFileSync(path.join(OUT, name), data);
    console.log(`${name}  ${data.length} B`);
  }
}
