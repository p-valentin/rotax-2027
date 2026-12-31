import { calculateComparison, buildSweepTable, buildAnafCalendar } from './tax-engine.js';
import { buildRoTaxXlsx } from './xlsx-writer.js';
import { openTaxReportPdf } from './pdf-renderer.js';
import { LICENSE_CONFIG, isProActive, verifyAndActivateLicense } from './license.js';

const $ = (id) => document.getElementById(id);

const state = {
  monthlyRevenue: 5000,
  currency: 'EUR',
  fxRate: 5.0,
  monthlyExpensesRon: 1000,
  pfaAccountingMonthly: 150,
  srlAccountingMonthly: 500,
  isAlsoSalaried: false,
  isPensioner: false,
  ownerIsMicroEmployee: true,
  srlProfitHasEmployee: false,
  otherPassiveAnnualRon: 0,
};

function fmt(n) {
  return Math.round(Number(n) || 0).toLocaleString('ro-RO');
}

function pct(n) {
  return ((Number(n) || 0) * 100).toFixed(1) + '%';
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderChart(sweep) {
  const svg = $('breakeven-svg');
  if (!svg) return;
  const W = 760, H = 260, padL = 62, padR = 24, padT = 18, padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const maxNet = Math.max(...sweep.flatMap((d) => [d.pfaNet, d.microEligible ? d.microNet : 0, d.profitNet, d.cimNet])) * 1.06;
  const x = (i) => padL + (i / (sweep.length - 1)) * plotW;
  const y = (val) => padT + plotH - (val / maxNet) * plotH;

  const makePath = (pts) => pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');

  const pfaPts = sweep.map((d, i) => [x(i), y(d.pfaNet)]);
  const microPts = sweep.filter((d) => d.microEligible).map((d) => [x(sweep.indexOf(d)), y(d.microNet)]);
  const profitPts = sweep.map((d, i) => [x(i), y(d.profitNet)]);
  const cimPts = sweep.map((d, i) => [x(i), y(d.cimNet)]);

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((frac) => {
      const gy = padT + plotH * (1 - frac);
      const val = Math.round((maxNet * frac) / 1000);
      return `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" stroke="#e2e8f0" stroke-dasharray="3,3"/>
              <text x="${padL - 8}" y="${(gy + 4).toFixed(1)}" text-anchor="end" font-size="10" fill="#64748b">${val}k</text>`;
    })
    .join('');

  const xLabels = sweep
    .filter((_, i) => i % 2 === 0 || i === sweep.length - 1)
    .map((d) => {
      const idx = sweep.indexOf(d);
      return `<text x="${x(idx).toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="#64748b">€${(d.eurMonthly / 1000).toFixed(d.eurMonthly % 1000 === 0 ? 0 : 1)}k</text>`;
    })
    .join('');

  // Vertical line at 8,333 EUR/mo = 100,000 EUR/yr Micro cap
  const capIdx = sweep.findIndex((d) => d.eurMonthly === 8300);
  const capX = capIdx >= 0 ? x(capIdx) : null;
  const capMarker = capX
    ? `<line x1="${capX.toFixed(1)}" y1="${padT}" x2="${capX.toFixed(1)}" y2="${padT + plotH}" stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="5,4"/>
       <text x="${(capX + 5).toFixed(1)}" y="${padT + 12}" font-size="10" font-weight="600" fill="#b45309">Plafon Micro 100k €</text>`
    : '';

  svg.innerHTML = `
    ${gridLines}
    ${capMarker}
    <path d="${makePath(cimPts)}" fill="none" stroke="#94a3b8" stroke-width="2" stroke-dasharray="4,3"/>
    <path d="${makePath(profitPts)}" fill="none" stroke="#6366f1" stroke-width="2.5"/>
    <path d="${makePath(microPts)}" fill="none" stroke="#f59e0b" stroke-width="2.8"/>
    <path d="${makePath(pfaPts)}" fill="none" stroke="#10b981" stroke-width="3"/>
    ${xLabels}
  `;
}

function updateProUi() {
  const pro = isProActive();
  const btn = $('pro-btn');
  btn.textContent = pro ? '✓ PRO Activ' : 'Activează Pro (€12)';
  btn.classList.toggle('btn-accent', !pro);
  btn.classList.toggle('btn-primary', pro);
  $('xlsx-pro-tag').classList.toggle('hidden', pro);
  $('pdf-pro-tag').classList.toggle('hidden', pro);
  $('gumroad-buy-link').href = LICENSE_CONFIG.GUMROAD_CHECKOUT_URL;
  const bundleLink = $('gumroad-bundle-link');
  if (bundleLink) bundleLink.href = LICENSE_CONFIG.BUNDLE_CHECKOUT_URL;
}

function render() {
  const res27 = calculateComparison(state, 2027);
  const res26 = calculateComparison(state, 2026);
  const sweep = buildSweepTable(state, 2027);
  const cal = buildAnafCalendar(res27);

  // Winner Banner
  $('winner-title').textContent = `Câștigător 2027: ${res27.winner.label}`;
  $('winner-sub').textContent = `Economisești +${fmt(res27.winner.advantageAnnual)} RON/an (+${fmt(res27.winner.advantageAnnual / 12)} RON/lună) față de ${res27.winner.runnerUpLabel} la un venit brut de ${fmt(res27.annualRevenueRon)} RON/an (${fmt(res27.annualRevenueEur)} EUR).`;

  // Micro warning
  const microWarn = $('micro-warning');
  if (!res27.micro.eligible) {
    microWarn.classList.remove('hidden');
    microWarn.textContent = `⚠️ Atenție: la ${fmt(res27.annualRevenueEur)} EUR/an depășești plafonul legal Micro de 100.000 EUR/an — SRL-ul trece automat la Impozit pe Profit (16%).`;
  } else {
    microWarn.classList.add('hidden');
  }

  // 4 Regime cards
  const regimes = [
    { data: res27.pfa, prev: res26.pfa, lines: [
      ['Venit net impozabil', fmt(res27.pfa.netBeforeTax) + ' RON'],
      ['CAS (Pensii 25%)', fmt(res27.pfa.cas) + ' RON'],
      ['CASS (Sănătate 10%, max 72 SM)', fmt(res27.pfa.cass) + ' RON'],
      ['Impozit venit (10%)', fmt(res27.pfa.incomeTax) + ' RON'],
      ['Contabilitate anuală', fmt(res27.pfa.accountingAnnual) + ' RON'],
    ]},
    { data: res27.micro, prev: res26.micro, lines: [
      ['Impozit Micro (1%)', fmt(res27.micro.revenueTax) + ' RON'],
      ['Taxe salariat minim (12 luni)', fmt(res27.micro.payrollTaxAnnual) + ' RON'],
      ['Impozit Dividende (16%)', fmt(res27.micro.dividendTax) + ' RON'],
      ['CASS Dividende (6/12/24 SM)', fmt(res27.micro.dividendCass) + ' RON'],
      ['Contabilitate anuală', fmt(res27.micro.accountingAnnual) + ' RON'],
    ]},
    { data: res27.profit, prev: res26.profit, lines: [
      ['Impozit Profit (16%)', fmt(res27.profit.corpTax) + ' RON'],
      ['Taxe salariat (dacă există)', fmt(res27.profit.payrollTaxAnnual) + ' RON'],
      ['Impozit Dividende (16%)', fmt(res27.profit.dividendTax) + ' RON'],
      ['CASS Dividende (6/12/24 SM)', fmt(res27.profit.dividendCass) + ' RON'],
      ['Contabilitate anuală', fmt(res27.profit.accountingAnnual) + ' RON'],
    ]},
    { data: res27.cim, prev: res26.cim, lines: [
      ['Salariu Brut echivalent/an', fmt(res27.cim.grossAnnual) + ' RON'],
      ['CAS Angajat (25%)', fmt(res27.cim.cas) + ' RON'],
      ['CASS Angajat (10%)', fmt(res27.cim.cass) + ' RON'],
      ['Impozit Venit (10%)', fmt(res27.cim.incomeTax) + ' RON'],
      ['CAM Angajator (2,25%)', fmt(res27.cim.cam) + ' RON'],
    ]},
  ];

  $('cards-grid').innerHTML = regimes
    .map(({ data, prev, lines }) => {
      const isWin = res27.winner.key === data.key;
      const delta27 = data.netAnnual - prev.netAnnual;
      const deltaStr = `${delta27 >= 0 ? '+' : ''}${fmt(delta27)} RON vs 2026`;
      return `
      <div class="regime-card ${isWin ? 'winner-card' : ''} ${!data.eligible ? 'disabled-card' : ''}">
        <div class="card-top">
          <h3>${data.label}</h3>
          ${isWin ? '<span class="pill win">OPTIM 2027</span>' : ''}
          ${!data.eligible ? '<span class="pill warn">PESTE 100k €</span>' : ''}
        </div>
        <div class="big-num">${fmt(data.netMonthly)} <small>RON/lună</small></div>
        <div class="sub-eur">≈ €${fmt(data.netMonthly / res27.fx)}/lună · ${fmt(data.netAnnual)} RON/an</div>
        <div class="rate-row">
          <span>Taxe totale: <strong>${fmt(data.totalTaxes)} RON</strong></span>
          <span class="pill">${pct(data.effectiveRate)}</span>
        </div>
        <div class="delta-line ${delta27 < 0 ? 'neg' : 'pos'}">${deltaStr}</div>
        <dl class="breakdown">
          ${lines.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}
        </dl>
      </div>`;
    })
    .join('');

  renderChart(sweep);

  // Sweep table preview (5 rows free, full 13 rows in Pro or Excel)
  $('sweep-tbody').innerHTML = sweep
    .map(
      (r) => `
      <tr>
        <td class="mono"><strong>€${fmt(r.eurMonthly)}</strong></td>
        <td class="mono">€${fmt(r.eurAnnual)}</td>
        <td class="num mono">${fmt(r.pfaNet)}</td>
        <td class="num mono">${r.microEligible ? fmt(r.microNet) : '<span class="muted">&gt;100k €</span>'}</td>
        <td class="num mono">${fmt(r.profitNet)}</td>
        <td class="num mono">${fmt(r.cimNet)}</td>
        <td><span class="pill win">${r.winner}</span></td>
        <td class="num mono">+${fmt(r.advantage)} RON</td>
      </tr>`
    )
    .join('');

  // Calendar preview
  $('cal-tbody').innerHTML = cal
    .map(
      (c) => `
      <tr>
        <td class="mono"><strong>${c.date}</strong></td>
        <td>${c.event}</td>
        <td class="num mono">${c.pfa ? fmt(c.pfa) + ' RON' : '—'}</td>
        <td class="num mono">${c.micro ? fmt(c.micro) + ' RON' : '—'}</td>
        <td class="num mono">${c.profit ? fmt(c.profit) + ' RON' : '—'}</td>
      </tr>`
    )
    .join('');

  updateProUi();
}

function openProModal() {
  $('license-msg').textContent = '';
  $('license-msg').className = 'form-msg';
  $('pro-modal').classList.add('open');
}

function closeProModal() {
  $('pro-modal').classList.remove('open');
}

function bindInputs() {
  const syncNum = (id, key) => {
    $(id).addEventListener('input', (e) => {
      state[key] = Number(e.target.value) || 0;
      render();
    });
  };
  syncNum('inp-revenue', 'monthlyRevenue');
  syncNum('inp-fx', 'fxRate');
  syncNum('inp-expenses', 'monthlyExpensesRon');
  syncNum('inp-pfa-acc', 'pfaAccountingMonthly');
  syncNum('inp-srl-acc', 'srlAccountingMonthly');
  syncNum('inp-passive', 'otherPassiveAnnualRon');

  $('inp-currency').addEventListener('change', (e) => {
    state.currency = e.target.value;
    render();
  });

  const syncCheck = (id, key) => {
    $(id).addEventListener('change', (e) => {
      state[key] = e.target.checked;
      render();
    });
  };
  syncCheck('chk-salaried', 'isAlsoSalaried');
  syncCheck('chk-pensioner', 'isPensioner');
  syncCheck('chk-owner-emp', 'ownerIsMicroEmployee');
  syncCheck('chk-profit-emp', 'srlProfitHasEmployee');

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.currency = 'EUR';
      $('inp-currency').value = 'EUR';
      state.monthlyRevenue = Number(btn.dataset.eur);
      $('inp-revenue').value = String(state.monthlyRevenue);
      render();
    });
  });

  $('export-xlsx-btn').addEventListener('click', () => {
    if (!isProActive()) {
      openProModal();
      return;
    }
    const bytes = buildRoTaxXlsx(state);
    downloadBlob(
      new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      `RoTax-2027-Simulator-${state.monthlyRevenue}${state.currency}.xlsx`
    );
  });

  $('export-pdf-btn').addEventListener('click', () => {
    if (!isProActive()) {
      openProModal();
      return;
    }
    openTaxReportPdf(calculateComparison(state, 2027), calculateComparison(state, 2026));
  });

  $('pro-btn').addEventListener('click', openProModal);
  $('modal-close').addEventListener('click', closeProModal);
  $('pro-modal').addEventListener('click', (e) => {
    if (e.target === $('pro-modal')) closeProModal();
  });

  $('activate-key-btn').addEventListener('click', async () => {
    const key = $('license-key-input').value;
    const msg = $('license-msg');
    msg.textContent = '...';
    msg.className = 'form-msg';
    const res = await verifyAndActivateLicense(key);
    if (res.ok) {
      msg.textContent = '✓ Pro activat!';
      msg.className = 'form-msg ok';
      render();
      setTimeout(closeProModal, 600);
    } else {
      msg.textContent = res.error;
      msg.className = 'form-msg err';
    }
  });
}

bindInputs();
render();
