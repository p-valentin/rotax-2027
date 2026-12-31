import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FISCAL_PRESETS, calcMinWagePayroll, calculateComparison, buildSweepTable } from '../src/tax-engine.js';
import { buildRoTaxXlsx } from '../src/xlsx-writer.js';

console.log('1. Verifying 2027 minimum wage payroll (4,325 RON, 200 RON exempt)...');
const p27 = calcMinWagePayroll(FISCAL_PRESETS[2027]);
assert.equal(p27.gross, 4325);
assert.equal(p27.cas, 1031);
assert.equal(p27.cass, 413);
assert.equal(p27.incomeTax, 182);
assert.equal(p27.net, 2699);
assert.equal(p27.cam, 93);
assert.equal(p27.employerCost, 4418);
assert.equal(p27.stateTaxes, 1719);

console.log('2. Verifying PFA vs Micro vs Profit vs CIM calculations at €5,000/mo...');
const res = calculateComparison({
  monthlyRevenue: 5000,
  currency: 'EUR',
  fxRate: 5.0,
  monthlyExpensesRon: 1000,
  pfaAccountingMonthly: 150,
  srlAccountingMonthly: 500,
}, 2027);
assert.equal(res.annualRevenueRon, 300000);
assert.equal(res.pfa.cas, 25950); // >= 24 * 4325 = 103,800
assert.equal(res.pfa.cass, 28620); // 10% of 286,200 (below 72 SM = 311,400)
assert.equal(res.micro.eligible, true);
assert.equal(res.micro.revenueTax, 3000);
assert.ok(res.pfa.netAnnual > res.cim.netAnnual);

console.log('3. Verifying >100,000 EUR/yr disables Micro eligibility...');
const high = calculateComparison({ monthlyRevenue: 10000, currency: 'EUR', fxRate: 5.0 }, 2027);
assert.equal(high.micro.eligible, false);
assert.equal(high.pfa.cass, 31140); // capped at 72 * 4325 * 10%

console.log('4. Verifying sweep table & 5-sheet live-formula .xlsx integrity...');
const sweep = buildSweepTable({ monthlyExpensesRon: 1000, fxRate: 5.0 }, 2027);
assert.equal(sweep.length, 13);

const xlsxBytes = buildRoTaxXlsx({
  monthlyRevenue: 5000,
  currency: 'EUR',
  fxRate: 5.0,
  monthlyExpensesRon: 1000,
  pfaAccountingMonthly: 150,
  srlAccountingMonthly: 500,
});
const tmpPath = path.join(os.tmpdir(), 'rotax-test.xlsx');
fs.writeFileSync(tmpPath, xlsxBytes);

const pyCheck = execFileSync('python3', [
  '-c',
  `
import zipfile, xml.etree.ElementTree as ET, sys
with zipfile.ZipFile(sys.argv[1]) as z:
    names = z.namelist()
    assert 'xl/workbook.xml' in names
    assert 'xl/worksheets/sheet5.xml' in names
    for n in names:
        if n.endswith('.xml') or n.endswith('.rels'):
            ET.fromstring(z.read(n))
    s2 = z.read('xl/worksheets/sheet2.xml').decode('utf-8')
    assert '<f>Input!B4</f>' in s2
    assert '<f>B5+B6+B7+B8</f>' in s2
print('XLSX OK:', len(names), 'entries')
`,
  tmpPath,
]).toString().trim();
console.log('  ', pyCheck);
fs.unlinkSync(tmpPath);
console.log('ALL ROTAX 2027 TESTS PASSED!');
