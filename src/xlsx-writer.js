// Zero-dependency OOXML .xlsx generator with LIVE EXCEL FORMULAS (<f>), styles, and ZIP store/deflate
import { calculateComparison, buildSweepTable, buildAnafCalendar } from './tax-engine.js';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function createZip(entries) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const data = typeof entry.data === 'string' ? enc.encode(entry.data) : entry.data;
    const crc = crc32(data);

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);

    localParts.push(lh, data);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);
    centralParts.push(ch);

    offset += lh.length + data.length;
  }

  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + centralSize + eocd.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of [...localParts, ...centralParts, eocd]) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

function xmlEsc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function colLetter(idx) {
  let s = '';
  let n = idx + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

// Cell formats:
// style 0 = normal text
// style 1 = header bold navy fill white text
// style 2 = currency integer (#,##0)
// style 3 = percent (0.0%)
// style 4 = section title bold light-blue fill
// style 5 = highlight bold green fill currency (#,##0)
// style 6 = highlight bold green fill text
function buildSheetXml(rows, colWidths = []) {
  const colsXml = colWidths.length
    ? `<cols>${colWidths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    : '';

  const rowsXml = rows
    .map((row, rIdx) => {
      const rNum = rIdx + 1;
      const cells = row
        .map((cell, cIdx) => {
          if (cell === null || cell === undefined || cell === '') return '';
          const ref = `${colLetter(cIdx)}${rNum}`;
          let s = 0;
          if (typeof cell === 'object' && cell !== null) {
            s = cell.s ?? 0;
            if (cell.f !== undefined) {
              const vTag = cell.v !== undefined ? `<v>${cell.v}</v>` : '';
              return `<c r="${ref}" s="${s}"><f>${xmlEsc(cell.f)}</f>${vTag}</c>`;
            }
            if (typeof cell.v === 'number') {
              return `<c r="${ref}" s="${s}"><v>${cell.v}</v></c>`;
            }
            return `<c r="${ref}" t="inlineStr" s="${s}"><is><t>${xmlEsc(cell.v)}</t></is></c>`;
          }
          if (typeof cell === 'number') {
            return `<c r="${ref}" s="2"><v>${cell}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr" s="${rIdx === 0 ? 1 : 0}"><is><t>${xmlEsc(cell)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rNum}">${cells}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  ${colsXml}
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;
}

export function buildRoTaxXlsx(input) {
  const res27 = calculateComparison(input, 2027);
  const res26 = calculateComparison(input, 2026);
  const sweep = buildSweepTable(input, 2027);
  const cal = buildAnafCalendar(res27);

  // Sheet 1: Input & Parametri 2027 (editable cells referenced by formulas in Sheet 2!)
  const s1Rows = [
    [{ v: 'Parametru / Input Editabil', s: 1 }, { v: 'Valoare', s: 1 }, { v: 'Unitate / Note', s: 1 }],
    [{ v: 'Venit Lunar Brut (în RON)', s: 0 }, { v: Math.round(res27.annualRevenueRon / 12), s: 5 }, { v: 'Modifică această celulă (B2) pentru recalcul automat', s: 0 }],
    [{ v: 'Curs EUR / RON', s: 0 }, { v: res27.fx, s: 2 }, { v: 'Folosit pentru plafonul Micro 100.000 EUR', s: 0 }],
    [{ v: 'Venit Anual Brut (RON)', s: 4 }, { f: 'B2*12', v: Math.round(res27.annualRevenueRon), s: 5 }, { v: 'Calculat automat', s: 0 }],
    [{ v: 'Venit Anual Brut (EUR)', s: 0 }, { f: 'B4/B3', v: Math.round(res27.annualRevenueEur), s: 2 }, { v: 'Plafon Micro = 100.000 EUR', s: 0 }],
    [{ v: 'Cheltuieli Deductibile Lunare (RON)', s: 0 }, { v: Number(input.monthlyExpensesRon) || 0, s: 5 }, { v: 'Echipamente, software, abonamente, etc.', s: 0 }],
    [{ v: 'Contabilitate PFA Lunară (RON)', s: 0 }, { v: Number(input.pfaAccountingMonthly ?? 150), s: 2 }, { v: 'Solo / contabil / aplicație', s: 0 }],
    [{ v: 'Contabilitate SRL Lunară (RON)', s: 0 }, { v: Number(input.srlAccountingMonthly ?? 500), s: 2 }, { v: 'Contabil + bilanț + D112', s: 0 }],
    [{ v: 'Salariu Minim Brut 2027 (RON)', s: 4 }, { v: 4325, s: 2 }, { v: 'Bază plafoane CAS/CASS 2027', s: 0 }],
    [{ v: 'Cost Firmă Salariat Minim 2027 (RON/lună)', s: 0 }, { v: res27.payroll.employerCost, s: 2 }, { v: '4.325 brut + 93 CAM = 4.418 RON', s: 0 }],
    [{ v: 'Salariu Net Minim 2027 (RON/lună)', s: 0 }, { v: res27.payroll.net, s: 2 }, { v: '2.699 RON în mână (cu 200 RON scutiți)', s: 0 }],
    [{ v: 'Taxe Salariu Minim 2027 (RON/lună)', s: 0 }, { f: 'B10-B11', v: res27.payroll.stateTaxes, s: 2 }, { v: 'CAS + CASS + Impozit + CAM = 1.719 RON', s: 0 }],
    [{ v: 'Cota Impozit Micro 2027', s: 0 }, { v: 0.01, s: 3 }, { v: '1% unic sub 100.000 EUR', s: 0 }],
    [{ v: 'Cota Impozit Profit 2027', s: 0 }, { v: 0.16, s: 3 }, { v: '16% din profit impozabil', s: 0 }],
    [{ v: 'Cota Impozit Dividende 2027', s: 0 }, { v: 0.16, s: 3 }, { v: '16% reținut la sursă', s: 0 }],
    [{ v: 'Plafon Maxim CASS PFA (nr. salarii)', s: 0 }, { v: 72, s: 2 }, { v: '72 × 4.325 = 311.400 RON (CASS max 31.140 RON)', s: 0 }],
  ];

  // Sheet 2: Comparatie 2027 (cu formule Excel LIVE legate de Sheet 1!)
  const s2Rows = [
    [
      { v: 'Indicator Anual (RON)', s: 1 },
      { v: 'PFA Sistem Real', s: 1 },
      { v: 'SRL Micro (1%)', s: 1 },
      { v: 'SRL Profit (16%)', s: 1 },
      { v: 'CIM (Echivalent)', s: 1 },
    ],
    [
      { v: 'Venit Anual Brut', s: 0 },
      { f: 'Input!B4', v: Math.round(res27.annualRevenueRon), s: 2 },
      { f: 'Input!B4', v: Math.round(res27.annualRevenueRon), s: 2 },
      { f: 'Input!B4', v: Math.round(res27.annualRevenueRon), s: 2 },
      { f: 'Input!B4', v: Math.round(res27.annualRevenueRon), s: 2 },
    ],
    [
      { v: 'Cheltuieli Deductibile + Contabilitate', s: 0 },
      { f: '(Input!B6+Input!B7)*12', v: Math.round(res27.annualExpensesRon + res27.pfa.accountingAnnual), s: 2 },
      { f: '(Input!B6+Input!B8)*12', v: Math.round(res27.annualExpensesRon + res27.micro.accountingAnnual), s: 2 },
      { f: '(Input!B6+Input!B8)*12', v: Math.round(res27.annualExpensesRon + res27.profit.accountingAnnual), s: 2 },
      { v: 0, s: 2 },
    ],
    [
      { v: 'Cost Salariu Minim (Angajator)', s: 0 },
      { v: 0, s: 2 },
      { f: 'Input!B10*12', v: res27.micro.payrollCostAnnual, s: 2 },
      { v: res27.profit.payrollCostAnnual, s: 2 },
      { v: 0, s: 2 },
    ],
    [
      { v: 'Impozit Micro (1%) / Profit (16%)', s: 0 },
      { v: 0, s: 2 },
      { f: 'ROUND(C2*Input!B13,0)', v: res27.micro.revenueTax, s: 2 },
      { f: 'ROUND(MAX(0,D2-D3-D4)*Input!B14,0)', v: res27.profit.corpTax, s: 2 },
      { v: 0, s: 2 },
    ],
    [
      { v: 'CAS (Pensii 25%) / Taxe Salariu', s: 0 },
      { f: 'IF(MAX(0,B2-B3)>=24*Input!B9,ROUND(24*Input!B9*0.25,0),IF(MAX(0,B2-B3)>=12*Input!B9,ROUND(12*Input!B9*0.25,0),0))', v: res27.pfa.cas, s: 2 },
      { f: 'Input!B12*12', v: res27.micro.payrollTaxAnnual, s: 2 },
      { v: res27.profit.payrollTaxAnnual, s: 2 },
      { f: 'ROUND((E2/1.0225)*0.25,0)', v: res27.cim.cas, s: 2 },
    ],
    [
      { v: 'CASS (Sănătate 10% - PFA / Dividende / CIM)', s: 0 },
      { f: 'ROUND(MIN(Input!B16*Input!B9,MAX(6*Input!B9,MAX(0,B2-B3)))*0.1,0)', v: res27.pfa.cass, s: 2 },
      { f: 'IF((MAX(0,C2-C3-C4-C5)-C8)>=24*Input!B9,ROUND(24*Input!B9*0.1,0),IF((MAX(0,C2-C3-C4-C5)-C8)>=12*Input!B9,ROUND(12*Input!B9*0.1,0),IF((MAX(0,C2-C3-C4-C5)-C8)>=6*Input!B9,ROUND(6*Input!B9*0.1,0),0)))', v: res27.micro.dividendCass, s: 2 },
      { f: 'IF((MAX(0,D2-D3-D4-D5)-D8)>=24*Input!B9,ROUND(24*Input!B9*0.1,0),IF((MAX(0,D2-D3-D4-D5)-D8)>=12*Input!B9,ROUND(12*Input!B9*0.1,0),IF((MAX(0,D2-D3-D4-D5)-D8)>=6*Input!B9,ROUND(6*Input!B9*0.1,0),0)))', v: res27.profit.dividendCass, s: 2 },
      { f: 'ROUND((E2/1.0225)*0.1,0)', v: res27.cim.cass, s: 2 },
    ],
    [
      { v: 'Impozit Venit (10%) / Dividende (16%)', s: 0 },
      { f: 'ROUND(MAX(0,B2-B3-B6-B7)*0.1,0)', v: res27.pfa.incomeTax, s: 2 },
      { f: 'ROUND(MAX(0,C2-C3-C4-C5)*Input!B15,0)', v: res27.micro.dividendTax, s: 2 },
      { f: 'ROUND(MAX(0,D2-D3-D4-D5)*Input!B15,0)', v: res27.profit.dividendTax, s: 2 },
      { f: 'ROUND(MAX(0,(E2/1.0225)-E6-E7)*0.1,0)+ROUND(E2-(E2/1.0225),0)', v: res27.cim.incomeTax + res27.cim.cam, s: 2 },
    ],
    [
      { v: 'TOTAL TAXE CĂTRE STAT (RON/an)', s: 4 },
      { f: 'B5+B6+B7+B8', v: res27.pfa.totalTaxes, s: 4 },
      { f: 'C5+C6+C7+C8', v: res27.micro.totalTaxes, s: 4 },
      { f: 'D5+D6+D7+D8', v: res27.profit.totalTaxes, s: 4 },
      { f: 'E6+E7+E8', v: res27.cim.totalTaxes, s: 4 },
    ],
    [
      { v: 'VENIT NET ÎN MÂNĂ (RON/an)', s: 6 },
      { f: 'MAX(0,B2-B3-B9)', v: res27.pfa.netAnnual, s: 5 },
      { f: 'MAX(0,(Input!B11*12)+(MAX(0,C2-C3-C4-C5)-C8)-C7)', v: res27.micro.netAnnual, s: 5 },
      { f: 'MAX(0,(MAX(0,D2-D3-D4-D5)-D8)-D7)', v: res27.profit.netAnnual, s: 5 },
      { f: 'MAX(0,E2-E9)', v: res27.cim.netAnnual, s: 5 },
    ],
    [
      { v: 'Venit Net Lunar Mediu (RON/lună)', s: 0 },
      { f: 'ROUND(B10/12,0)', v: Math.round(res27.pfa.netMonthly), s: 2 },
      { f: 'ROUND(C10/12,0)', v: Math.round(res27.micro.netMonthly), s: 2 },
      { f: 'ROUND(D10/12,0)', v: Math.round(res27.profit.netMonthly), s: 2 },
      { f: 'ROUND(E10/12,0)', v: Math.round(res27.cim.netMonthly), s: 2 },
    ],
    [
      { v: 'Venit Net Lunar Mediu (EUR/lună)', s: 0 },
      { f: 'ROUND(B11/Input!B3,0)', v: Math.round(res27.pfa.netMonthly / res27.fx), s: 2 },
      { f: 'ROUND(C11/Input!B3,0)', v: Math.round(res27.micro.netMonthly / res27.fx), s: 2 },
      { f: 'ROUND(D11/Input!B3,0)', v: Math.round(res27.profit.netMonthly / res27.fx), s: 2 },
      { f: 'ROUND(E11/Input!B3,0)', v: Math.round(res27.cim.netMonthly / res27.fx), s: 2 },
    ],
    [
      { v: 'Rată Efectivă Taxe (% din Brut)', s: 0 },
      { f: 'IF(B2>0,B9/B2,0)', v: res27.pfa.effectiveRate, s: 3 },
      { f: 'IF(C2>0,C9/C2,0)', v: res27.micro.effectiveRate, s: 3 },
      { f: 'IF(D2>0,D9/D2,0)', v: res27.profit.effectiveRate, s: 3 },
      { f: 'IF(E2>0,E9/E2,0)', v: res27.cim.effectiveRate, s: 3 },
    ],
  ];

  // Sheet 3: 2026 vs 2027 Delta
  const s3Rows = [
    [
      { v: 'Regim Fiscal', s: 1 },
      { v: 'Net Anual 2026 (RON)', s: 1 },
      { v: 'Net Anual 2027 (RON)', s: 1 },
      { v: 'Diferență 2027 vs 2026 (RON)', s: 1 },
      { v: 'Taxe 2026 (RON)', s: 1 },
      { v: 'Taxe 2027 (RON)', s: 1 },
    ],
    ['PFA Sistem Real', res26.pfa.netAnnual, res27.pfa.netAnnual, { f: 'C2-B2', v: res27.pfa.netAnnual - res26.pfa.netAnnual, s: 2 }, res26.pfa.totalTaxes, res27.pfa.totalTaxes],
    ['SRL Micro (1%)', res26.micro.netAnnual, res27.micro.netAnnual, { f: 'C3-B3', v: res27.micro.netAnnual - res26.micro.netAnnual, s: 2 }, res26.micro.totalTaxes, res27.micro.totalTaxes],
    ['SRL Profit (16%)', res26.profit.netAnnual, res27.profit.netAnnual, { f: 'C4-B4', v: res27.profit.netAnnual - res26.profit.totalTaxes + res26.profit.totalTaxes - res26.profit.netAnnual, s: 2 }, res26.profit.totalTaxes, res27.profit.totalTaxes],
    ['CIM (Salariat)', res26.cim.netAnnual, res27.cim.netAnnual, { f: 'C5-B5', v: res27.cim.netAnnual - res26.cim.netAnnual, s: 2 }, res26.cim.totalTaxes, res27.cim.totalTaxes],
  ];
  s3Rows[3][3].v = res27.profit.netAnnual - res26.profit.netAnnual;

  // Sheet 4: Praguri 1.500 - 15.000 EUR/lună
  const s4Rows = [
    [
      { v: 'Venit Lunar (EUR)', s: 1 },
      { v: 'Venit Anual (EUR)', s: 1 },
      { v: 'PFA Net Anual (RON)', s: 1 },
      { v: 'PFA Taxe %', s: 1 },
      { v: 'Micro Net Anual (RON)', s: 1 },
      { v: 'Eligibil Micro?', s: 1 },
      { v: 'SRL Profit Net (RON)', s: 1 },
      { v: 'CIM Net (RON)', s: 1 },
      { v: 'Câștigător 2027', s: 1 },
      { v: 'Economie vs #2 (RON)', s: 1 },
    ],
    ...sweep.map((r) => [
      r.eurMonthly,
      r.eurAnnual,
      r.pfaNet,
      { v: r.pfaRate, s: 3 },
      r.microEligible ? r.microNet : { v: 'Peste 100k EUR', s: 0 },
      r.microEligible ? 'DA' : 'NU',
      r.profitNet,
      r.cimNet,
      { v: r.winner, s: 6 },
      r.advantage,
    ]),
  ];

  // Sheet 5: Calendar Plăți ANAF 2027
  const s5Rows = [
    [
      { v: 'Termen ANAF', s: 1 },
      { v: 'Obligație / Declarație', s: 1 },
      { v: 'PFA Estimare (RON)', s: 1 },
      { v: 'SRL Micro Estimare (RON)', s: 1 },
      { v: 'SRL Profit Estimare (RON)', s: 1 },
    ],
    ...cal.map((c) => [c.date, c.event, c.pfa, c.micro, c.profit]),
  ];

  const sheets = [
    { name: 'Input', xml: buildSheetXml(s1Rows, [40, 16, 46]) },
    { name: 'Comparatie_2027', xml: buildSheetXml(s2Rows, [38, 18, 18, 18, 18]) },
    { name: 'Delta_2026_2027', xml: buildSheetXml(s3Rows, [22, 20, 20, 24, 18, 18]) },
    { name: 'Praguri_BreakEven', xml: buildSheetXml(s4Rows, [16, 16, 18, 12, 20, 14, 18, 16, 18, 18]) },
    { name: 'Calendar_ANAF_2027', xml: buildSheetXml(s5Rows, [20, 48, 18, 22, 22]) },
  ];

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4">
    <font><sz val="10"/><name val="Calibri"/><color rgb="FF0F172A"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FF0F172A"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FF065F46"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFD1FAE5"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="7">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="3" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"/>
    <xf numFmtId="3" fontId="3" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"/>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n  ')}
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const wbXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheets.map((s, i) => `<sheet name="${xmlEsc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('\n    ')}
  </sheets>
</workbook>`;

  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n  ')}
  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  return createZip([
    { name: '[Content_Types].xml', data: contentTypes },
    { name: '_rels/.rels', data: rootRels },
    { name: 'xl/workbook.xml', data: wbXml },
    { name: 'xl/_rels/workbook.xml.rels', data: wbRels },
    { name: 'xl/styles.xml', data: stylesXml },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: s.xml })),
  ]);
}
