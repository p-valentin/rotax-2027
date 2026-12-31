// Romanian 2026 & 2027 Fiscal Engine: PFA Sistem Real, SRL Micro (1%), SRL Profit (16%), CIM
// Verified against Romanian Fiscal Code (Legea 227/2015) updates effective Jan 1, 2026 & Jan 1, 2027.

export const FISCAL_PRESETS = {
  2027: {
    year: 2027,
    minWageGross: 4325,        // Salariu minim brut 2027 (RON)
    minWageExempt: 200,        // Sumă neimpozabilă salariu minim 2027 (RON)
    minWagePersonalDed: 865,   // Deducere personală de bază (0 persoane în întreținere)
    casRate: 0.25,
    cassRate: 0.10,
    camRate: 0.0225,
    incomeTaxRate: 0.10,
    microRate: 0.01,           // Cota unică 1% microîntreprindere
    microCapEur: 100000,       // Plafon 100.000 EUR microîntreprindere
    profitTaxRate: 0.16,       // Impozit pe profit 16%
    dividendTaxRate: 0.16,     // Impozit pe dividende 16% (2026 & 2027)
    pfaCasThresholds: [12, 24],
    pfaCassMinMult: 6,
    pfaCassMaxMult: 72,        // Plafon maxim CASS PFA 2027 = 72 salarii minime (311.400 RON)
    divCassThresholds: [6, 12, 24],
  },
  2026: {
    year: 2026,
    minWageGross: 4050,        // Salariu minim brut 2026 (RON)
    minWageExempt: 300,        // Sumă neimpozabilă 300 RON
    minWagePersonalDed: 810,   // Deducere personală de bază
    casRate: 0.25,
    cassRate: 0.10,
    camRate: 0.0225,
    incomeTaxRate: 0.10,
    microRate: 0.01,
    microCapEur: 100000,
    profitTaxRate: 0.16,
    dividendTaxRate: 0.16,
    pfaCasThresholds: [12, 24],
    pfaCassMinMult: 6,
    pfaCassMaxMult: 60,        // Plafon maxim CASS PFA 2026 = 60 salarii minime (243.000 RON)
    divCassThresholds: [6, 12, 24],
  },
};

export function calcMinWagePayroll(cfg) {
  const base = Math.max(0, cfg.minWageGross - cfg.minWageExempt);
  const cas = Math.round(base * cfg.casRate);
  const cass = Math.round(base * cfg.cassRate);
  const taxable = Math.max(0, base - cas - cass - cfg.minWagePersonalDed);
  const incomeTax = Math.round(taxable * cfg.incomeTaxRate);
  const net = cfg.minWageGross - cas - cass - incomeTax;
  const cam = Math.round(base * cfg.camRate);
  const employerCost = cfg.minWageGross + cam;
  const stateTaxes = cas + cass + incomeTax + cam;
  return {
    gross: cfg.minWageGross,
    cas,
    cass,
    incomeTax,
    net,
    cam,
    employerCost,
    stateTaxes,
  };
}

export function calcDividendCass(netDividendsAnnual, cfg) {
  const sm = cfg.minWageGross;
  const [t6, t12, t24] = cfg.divCassThresholds;
  if (netDividendsAnnual >= t24 * sm) return Math.round(t24 * sm * cfg.cassRate);
  if (netDividendsAnnual >= t12 * sm) return Math.round(t12 * sm * cfg.cassRate);
  if (netDividendsAnnual >= t6 * sm) return Math.round(t6 * sm * cfg.cassRate);
  return 0;
}

export function calculateComparison(input, year = 2027) {
  const cfg = FISCAL_PRESETS[year] || FISCAL_PRESETS[2027];
  const fx = Number(input.fxRate) || 5.0;
  const monthlyRevenueRon =
    input.currency === 'EUR' ? (Number(input.monthlyRevenue) || 0) * fx : Number(input.monthlyRevenue) || 0;
  const annualRevenueRon = monthlyRevenueRon * 12;
  const annualRevenueEur = annualRevenueRon / fx;

  const monthlyExpensesRon = Number(input.monthlyExpensesRon) || 0;
  const annualExpensesRon = monthlyExpensesRon * 12;

  const pfaAccountingMonthly = Number(input.pfaAccountingMonthly ?? 150);
  const srlAccountingMonthly = Number(input.srlAccountingMonthly ?? 500);
  const isAlsoSalaried = Boolean(input.isAlsoSalaried);
  const isPensioner = Boolean(input.isPensioner);
  const ownerIsMicroEmployee = input.ownerIsMicroEmployee !== false; // default true
  const srlProfitHasEmployee = Boolean(input.srlProfitHasEmployee);  // default false
  const otherPassiveAnnualRon = Number(input.otherPassiveAnnualRon) || 0;

  const sm = cfg.minWageGross;
  const payroll = calcMinWagePayroll(cfg);

  // 1. PFA Sistem Real
  const pfaCosts = annualExpensesRon + pfaAccountingMonthly * 12;
  const pfaNetBeforeTax = Math.max(0, annualRevenueRon - pfaCosts);

  let pfaCas = 0;
  if (!isPensioner) {
    if (pfaNetBeforeTax >= 24 * sm) pfaCas = Math.round(24 * sm * cfg.casRate);
    else if (pfaNetBeforeTax >= 12 * sm) pfaCas = Math.round(12 * sm * cfg.casRate);
  }

  let pfaCass = 0;
  if (pfaNetBeforeTax > 0 || !isAlsoSalaried) {
    const maxCassBase = cfg.pfaCassMaxMult * sm;
    const minCassBase = isAlsoSalaried ? 0 : cfg.pfaCassMinMult * sm;
    const cassBase = Math.min(maxCassBase, Math.max(minCassBase, pfaNetBeforeTax));
    pfaCass = Math.round(cassBase * cfg.cassRate);
  }

  const pfaTaxable = Math.max(0, pfaNetBeforeTax - pfaCas - pfaCass);
  const pfaIncomeTax = Math.round(pfaTaxable * cfg.incomeTaxRate);
  const pfaTotalTaxes = pfaCas + pfaCass + pfaIncomeTax;
  const pfaNetAnnual = Math.max(0, pfaNetBeforeTax - pfaTotalTaxes);
  const pfaEffectiveRate = annualRevenueRon > 0 ? pfaTotalTaxes / annualRevenueRon : 0;

  // 2. SRL Microîntreprindere (1% + 1 salariat + 16% dividende + CASS dividende)
  const microEligible = annualRevenueEur <= cfg.microCapEur;
  const microAccountingAnnual = srlAccountingMonthly * 12;
  const microPayrollCostAnnual = payroll.employerCost * 12;
  const microSalaryNetAnnual = ownerIsMicroEmployee ? payroll.net * 12 : 0;
  const microPayrollTaxAnnual = payroll.stateTaxes * 12;
  const microRevenueTax = Math.round(annualRevenueRon * cfg.microRate);

  const microProfitBeforeDiv = Math.max(
    0,
    annualRevenueRon - annualExpensesRon - microAccountingAnnual - microPayrollCostAnnual - microRevenueTax
  );
  const microDivTax = Math.round(microProfitBeforeDiv * cfg.dividendTaxRate);
  const microNetDivs = microProfitBeforeDiv - microDivTax;
  const microDivCass = calcDividendCass(microNetDivs + otherPassiveAnnualRon, cfg);
  const microTotalTaxes = microRevenueTax + microPayrollTaxAnnual + microDivTax + microDivCass;
  const microNetAnnual = Math.max(0, microSalaryNetAnnual + microNetDivs - microDivCass);
  const microEffectiveRate = annualRevenueRon > 0 ? microTotalTaxes / annualRevenueRon : 0;

  // 3. SRL Impozit pe Profit (16% profit + 16% dividende + CASS dividende, 0 sau 1 salariat)
  const profitAccountingAnnual = srlAccountingMonthly * 12;
  const profitPayrollCostAnnual = srlProfitHasEmployee ? payroll.employerCost * 12 : 0;
  const profitSalaryNetAnnual = srlProfitHasEmployee && ownerIsMicroEmployee ? payroll.net * 12 : 0;
  const profitPayrollTaxAnnual = srlProfitHasEmployee ? payroll.stateTaxes * 12 : 0;

  const profitTaxable = Math.max(0, annualRevenueRon - annualExpensesRon - profitAccountingAnnual - profitPayrollCostAnnual);
  const profitCorpTax = Math.round(profitTaxable * cfg.profitTaxRate);
  const profitDistributable = Math.max(0, profitTaxable - profitCorpTax);
  const profitDivTax = Math.round(profitDistributable * cfg.dividendTaxRate);
  const profitNetDivs = profitDistributable - profitDivTax;
  const profitDivCass = calcDividendCass(profitNetDivs + otherPassiveAnnualRon, cfg);
  const profitTotalTaxes = profitCorpTax + profitPayrollTaxAnnual + profitDivTax + profitDivCass;
  const profitNetAnnual = Math.max(0, profitSalaryNetAnnual + profitNetDivs - profitDivCass);
  const profitEffectiveRate = annualRevenueRon > 0 ? profitTotalTaxes / annualRevenueRon : 0;

  // 4. CIM (Contract Individual de Muncă - echivalent pentru același buget brut al angajatorului)
  const cimGrossAnnual = annualRevenueRon / (1 + cfg.camRate);
  const cimCam = Math.round(annualRevenueRon - cimGrossAnnual);
  const cimCas = Math.round(cimGrossAnnual * cfg.casRate);
  const cimCass = Math.round(cimGrossAnnual * cfg.cassRate);
  const cimIncomeTax = Math.round(Math.max(0, cimGrossAnnual - cimCas - cimCass) * cfg.incomeTaxRate);
  const cimTotalTaxes = cimCam + cimCas + cimCass + cimIncomeTax;
  const cimNetAnnual = Math.max(0, annualRevenueRon - cimTotalTaxes);
  const cimEffectiveRate = annualRevenueRon > 0 ? cimTotalTaxes / annualRevenueRon : 0;

  const candidates = [
    { key: 'pfa', label: 'PFA Sistem Real', eligible: true, netAnnual: pfaNetAnnual, totalTaxes: pfaTotalTaxes },
    { key: 'micro', label: 'SRL Micro (1%)', eligible: microEligible, netAnnual: microNetAnnual, totalTaxes: microTotalTaxes },
    { key: 'profit', label: 'SRL Profit (16%)', eligible: true, netAnnual: profitNetAnnual, totalTaxes: profitTotalTaxes },
    { key: 'cim', label: 'CIM (Salariat)', eligible: true, netAnnual: cimNetAnnual, totalTaxes: cimTotalTaxes },
  ];

  const eligibleSorted = candidates.filter((c) => c.eligible).sort((a, b) => b.netAnnual - a.netAnnual);
  const winner = eligibleSorted[0];
  const runnerUp = eligibleSorted[1];

  return {
    year: cfg.year,
    cfg,
    fx,
    payroll,
    annualRevenueRon,
    annualRevenueEur,
    annualExpensesRon,
    pfa: {
      key: 'pfa',
      label: 'PFA Sistem Real',
      eligible: true,
      accountingAnnual: pfaAccountingMonthly * 12,
      netBeforeTax: pfaNetBeforeTax,
      cas: pfaCas,
      cass: pfaCass,
      incomeTax: pfaIncomeTax,
      totalTaxes: pfaTotalTaxes,
      netAnnual: pfaNetAnnual,
      netMonthly: pfaNetAnnual / 12,
      effectiveRate: pfaEffectiveRate,
    },
    micro: {
      key: 'micro',
      label: 'SRL Micro (1%)',
      eligible: microEligible,
      ineligibleReason: microEligible ? '' : `Depășește plafonul de ${cfg.microCapEur.toLocaleString('ro-RO')} EUR/an`,
      accountingAnnual: microAccountingAnnual,
      payrollCostAnnual: microPayrollCostAnnual,
      payrollTaxAnnual: microPayrollTaxAnnual,
      salaryNetAnnual: microSalaryNetAnnual,
      revenueTax: microRevenueTax,
      dividendTax: microDivTax,
      dividendCass: microDivCass,
      netDividends: microNetDivs,
      totalTaxes: microTotalTaxes,
      netAnnual: microNetAnnual,
      netMonthly: microNetAnnual / 12,
      effectiveRate: microEffectiveRate,
    },
    profit: {
      key: 'profit',
      label: 'SRL Profit (16%)',
      eligible: true,
      accountingAnnual: profitAccountingAnnual,
      payrollCostAnnual: profitPayrollCostAnnual,
      payrollTaxAnnual: profitPayrollTaxAnnual,
      salaryNetAnnual: profitSalaryNetAnnual,
      corpTax: profitCorpTax,
      dividendTax: profitDivTax,
      dividendCass: profitDivCass,
      netDividends: profitNetDivs,
      totalTaxes: profitTotalTaxes,
      netAnnual: profitNetAnnual,
      netMonthly: profitNetAnnual / 12,
      effectiveRate: profitEffectiveRate,
    },
    cim: {
      key: 'cim',
      label: 'CIM (Salariat)',
      eligible: true,
      grossAnnual: Math.round(cimGrossAnnual),
      cam: cimCam,
      cas: cimCas,
      cass: cimCass,
      incomeTax: cimIncomeTax,
      totalTaxes: cimTotalTaxes,
      netAnnual: cimNetAnnual,
      netMonthly: cimNetAnnual / 12,
      effectiveRate: cimEffectiveRate,
    },
    winner: {
      key: winner.key,
      label: winner.label,
      advantageAnnual: winner.netAnnual - runnerUp.netAnnual,
      runnerUpLabel: runnerUp.label,
    },
  };
}

export function buildSweepTable(baseInput, year = 2027) {
  const eurPoints = [1500, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 8300, 9000, 10000, 12000, 15000];
  return eurPoints.map((eurMo) => {
    const res = calculateComparison({ ...baseInput, currency: 'EUR', monthlyRevenue: eurMo }, year);
    return {
      eurMonthly: eurMo,
      eurAnnual: eurMo * 12,
      ronAnnual: res.annualRevenueRon,
      pfaNet: res.pfa.netAnnual,
      pfaRate: res.pfa.effectiveRate,
      microEligible: res.micro.eligible,
      microNet: res.micro.netAnnual,
      microRate: res.micro.effectiveRate,
      profitNet: res.profit.netAnnual,
      profitRate: res.profit.effectiveRate,
      cimNet: res.cim.netAnnual,
      winner: res.winner.label,
      advantage: res.winner.advantageAnnual,
    };
  });
}

export function buildAnafCalendar(res) {
  const qMicro = Math.round(res.micro.revenueTax / 4);
  const qProfit = Math.round(res.profit.corpTax / 4);
  const qMicroDivTax = Math.round(res.micro.dividendTax / 4);
  const mPayrollTax = Math.round(res.payroll.stateTaxes);
  const duTotalPfa = res.pfa.totalTaxes;
  return [
    { date: '25 Ianuarie 2027', event: 'D112 Salariu (Dec 2026) + D100 Micro/Profit T4 2026', pfa: 0, micro: mPayrollTax + qMicro, profit: qProfit },
    { date: '25 Februarie 2027', event: 'D112 Salariu Ianuarie 2027', pfa: 0, micro: mPayrollTax, profit: 0 },
    { date: '25 Martie 2027', event: 'D112 Salariu Februarie 2027', pfa: 0, micro: mPayrollTax, profit: 0 },
    { date: '25 Aprilie 2027', event: 'D112 Martie + D100 T1 2027 + Impozit Dividende Interimare T1', pfa: 0, micro: mPayrollTax + qMicro + qMicroDivTax, profit: qProfit + Math.round(res.profit.dividendTax / 4) },
    { date: '25 Mai 2027', event: 'Declarația Unică (pentru venituri 2026) + D112 Aprilie + Bilanț SRL', pfa: duTotalPfa, micro: mPayrollTax + res.micro.dividendCass, profit: res.profit.dividendCass },
    { date: '25 Iunie 2027', event: 'D112 Salariu Mai 2027', pfa: 0, micro: mPayrollTax, profit: 0 },
    { date: '25 Iulie 2027', event: 'D112 Iunie + D100 T2 2027 + Impozit Dividende T2', pfa: 0, micro: mPayrollTax + qMicro + qMicroDivTax, profit: qProfit + Math.round(res.profit.dividendTax / 4) },
    { date: '25 August 2027', event: 'D112 Salariu Iulie 2027', pfa: 0, micro: mPayrollTax, profit: 0 },
    { date: '25 Septembrie 2027', event: 'D112 Salariu August 2027', pfa: 0, micro: mPayrollTax, profit: 0 },
    { date: '25 Octombrie 2027', event: 'D112 Septembrie + D100 T3 2027 + Impozit Dividende T3', pfa: 0, micro: mPayrollTax + qMicro + qMicroDivTax, profit: qProfit + Math.round(res.profit.dividendTax / 4) },
    { date: '25 Noiembrie 2027', event: 'D112 Salariu Octombrie 2027', pfa: 0, micro: mPayrollTax, profit: 0 },
    { date: '25 Decembrie 2027', event: 'D112 Salariu Noiembrie 2027 + Rezervă fiscală final de an', pfa: 0, micro: mPayrollTax, profit: 0 },
    { date: '25 Mai 2028', event: 'Declarația Unică 2028 (regularizare taxe aferente anului 2027)', pfa: duTotalPfa, micro: res.micro.dividendCass, profit: res.profit.dividendCass },
  ];
}
