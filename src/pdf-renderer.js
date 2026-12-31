// Printable A4 Accountant Report for RoTax 2027
import { buildAnafCalendar } from './tax-engine.js';

function fmt(n) {
  return Math.round(Number(n) || 0).toLocaleString('ro-RO');
}

function pct(n) {
  return ((Number(n) || 0) * 100).toFixed(1) + '%';
}

export function openTaxReportPdf(res27, res26) {
  const cal = buildAnafCalendar(res27);
  const html = `<!doctype html>
<html lang="ro">
<head>
<meta charset="utf-8"/>
<title>Raport Fiscal 2027 — PFA vs SRL Micro vs SRL Profit vs CIM | RoTax 2027</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif; color: #0f172a; margin: 0; background: #f1f5f9; }
  .toolbar { position: sticky; top: 0; background: #0f172a; color: #fff; padding: 12px 24px; display: flex; justify-content: space-between; align-items: center; }
  .toolbar button { background: #10b981; color: #052e16; border: 0; padding: 8px 16px; border-radius: 6px; font-weight: 700; cursor: pointer; }
  .sheet { background: #fff; max-width: 210mm; margin: 20px auto; padding: 16mm; box-shadow: 0 2px 12px rgba(0,0,0,0.08); }
  h1 { margin: 0 0 4px; font-size: 22px; }
  .sub { color: #475569; font-size: 13px; margin-bottom: 18px; }
  .winner { background: #ecfdf5; border: 1px solid #10b981; padding: 12px 14px; border-radius: 8px; margin-bottom: 18px; font-size: 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 18px; }
  th { background: #0f172a; color: #fff; text-align: left; padding: 8px; }
  td { padding: 7px 8px; border-bottom: 1px solid #e2e8f0; }
  .num { text-align: right; font-family: ui-monospace, Menlo, monospace; }
  .bold td { font-weight: 700; background: #f8fafc; }
  .foot { font-size: 10px; color: #64748b; border-top: 1px dashed #cbd5e1; padding-top: 8px; }
  @media print { body { background: #fff; } .toolbar { display: none; } .sheet { margin: 0; padding: 0; box-shadow: none; } }
</style>
</head>
<body>
  <div class="toolbar">
    <span><strong>RoTax 2027 Pro</strong> — Raport Comparativ Pregătit pentru Contabil</span>
    <button onclick="window.print()">Printează / Salvează PDF</button>
  </div>
  <article class="sheet">
    <h1>Simulare Fiscală România 2027 — PFA vs SRL vs CIM</h1>
    <div class="sub">Venit anual brut: <strong>${fmt(res27.annualRevenueRon)} RON</strong> (~${fmt(res27.annualRevenueEur)} EUR la curs ${res27.fx}) · Salariu minim 2027: 4.325 RON · Impozit dividende: 16%</div>

    <div class="winner">
      <strong>Varianta optimă 2027: ${res27.winner.label}</strong> — economisește <strong>${fmt(res27.winner.advantageAnnual)} RON/an</strong> față de ${res27.winner.runnerUpLabel}.
    </div>

    <table>
      <thead>
        <tr>
          <th>Indicator Anual (RON)</th>
          <th class="num">PFA Sistem Real</th>
          <th class="num">SRL Micro (1%)</th>
          <th class="num">SRL Profit (16%)</th>
          <th class="num">CIM (Echivalent)</th>
        </tr>
      </thead>
      <tbody>
        <tr><td>Venit Anual Brut</td><td class="num">${fmt(res27.annualRevenueRon)}</td><td class="num">${fmt(res27.annualRevenueRon)}</td><td class="num">${fmt(res27.annualRevenueRon)}</td><td class="num">${fmt(res27.annualRevenueRon)}</td></tr>
        <tr><td>Cheltuieli + Contabilitate</td><td class="num">${fmt(res27.annualExpensesRon + res27.pfa.accountingAnnual)}</td><td class="num">${fmt(res27.annualExpensesRon + res27.micro.accountingAnnual)}</td><td class="num">${fmt(res27.annualExpensesRon + res27.profit.accountingAnnual)}</td><td class="num">0</td></tr>
        <tr><td>Total Taxe Stat (CAS/CASS/Impozite)</td><td class="num">${fmt(res27.pfa.totalTaxes)}</td><td class="num">${fmt(res27.micro.totalTaxes)}</td><td class="num">${fmt(res27.profit.totalTaxes)}</td><td class="num">${fmt(res27.cim.totalTaxes)}</td></tr>
        <tr class="bold"><td>Venit Net Anual (în mână)</td><td class="num">${fmt(res27.pfa.netAnnual)}</td><td class="num">${res27.micro.eligible ? fmt(res27.micro.netAnnual) : 'Neeligibil (>100k €)'}</td><td class="num">${fmt(res27.profit.netAnnual)}</td><td class="num">${fmt(res27.cim.netAnnual)}</td></tr>
        <tr><td>Venit Net Lunar Mediu</td><td class="num">${fmt(res27.pfa.netMonthly)} RON</td><td class="num">${res27.micro.eligible ? fmt(res27.micro.netMonthly) + ' RON' : '—'}</td><td class="num">${fmt(res27.profit.netMonthly)} RON</td><td class="num">${fmt(res27.cim.netMonthly)} RON</td></tr>
        <tr><td>Rată Efectivă Taxe</td><td class="num">${pct(res27.pfa.effectiveRate)}</td><td class="num">${pct(res27.micro.effectiveRate)}</td><td class="num">${pct(res27.profit.effectiveRate)}</td><td class="num">${pct(res27.cim.effectiveRate)}</td></tr>
        <tr><td>Diferență Net 2027 vs 2026</td><td class="num">${fmt(res27.pfa.netAnnual - res26.pfa.netAnnual)}</td><td class="num">${fmt(res27.micro.netAnnual - res26.micro.netAnnual)}</td><td class="num">${fmt(res27.profit.netAnnual - res26.profit.netAnnual)}</td><td class="num">${fmt(res27.cim.netAnnual - res26.cim.netAnnual)}</td></tr>
      </tbody>
    </table>

    <h2 style="font-size:15px; margin:16px 0 8px;">Calendar Estimativ Plăți ANAF 2027</h2>
    <table>
      <thead><tr><th>Termen</th><th>Declarație / Obligație</th><th class="num">PFA</th><th class="num">SRL Micro</th><th class="num">SRL Profit</th></tr></thead>
      <tbody>
        ${cal.map((c) => `<tr><td>${c.date}</td><td>${c.event}</td><td class="num">${fmt(c.pfa)}</td><td class="num">${fmt(c.micro)}</td><td class="num">${fmt(c.profit)}</td></tr>`).join('')}
      </tbody>
    </table>

    <div class="foot">Generat 100% local cu RoTax 2027 Pro · Scop informativ — confirmați încadrarea fiscală cu un contabil autorizat CECCAR înainte de decizii fiscale.</div>
  </article>
</body>
</html>`;
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  return true;
}
