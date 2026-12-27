/** Inputs share a period, scale and currency. Dividends, capex and working-capital increases are positive outflows. */
export interface Accounts {
  income: number; dividends: number; otherRetained: number; retainedChange: number;
  nonCash: number; workingCapitalIncrease: number; operating: number;
  cashBefore: number; cash: number; cashMovement: number;
  receivables: number; inventory: number; otherCA: number; currentAssets: number;
  shortDebt: number; longDebt: number; otherLiabilities: number; liabilities: number;
  price: number; shares: number; cap: number;
}

export function accountingLinks(a: Accounts) {
  return [
    ['retained', a.retainedChange + a.dividends - a.otherRetained, a.income, .03],
    ['operating', a.income + a.nonCash - a.workingCapitalIncrease, a.operating, .05],
    ['cash', a.cashMovement, a.cash - a.cashBefore, .01],
    ['assets', a.cash + a.receivables + a.inventory + a.otherCA, a.currentAssets, .02],
    ['liabilities', a.shortDebt + a.longDebt + a.otherLiabilities, a.liabilities, .02],
    ['capitalization', a.price * a.shares, a.cap, .02],
  ] as const;
}

export interface Financials extends Accounts {
  assets: number; equity: number; priorEquity: number; roe?: number; capex: number; displayedFcf: number;
}

export function reconcile(a: Financials, mode: 'screen' | 'graham' | 'moat') {
  const failures: { name: string; gap?: number; fraction?: number }[] = [];
  const residuals: typeof failures = [];
  const check = (name: string, calculated: number, reported: number, tolerance: number, absolute = false) => {
    if (![calculated, reported].every(Number.isFinite)) {
      failures.push({ name });
      return;
    }
    const gap = calculated - reported;
    const rounding = Number.EPSILON * Math.max(Math.abs(calculated), Math.abs(reported)) * 4;
    if (Math.abs(gap) <= rounding) return;
    const limit = absolute ? tolerance : tolerance * Math.abs(reported);
    const record = { name, gap, fraction: reported === 0 ? undefined : gap / Math.abs(reported) };
    (Math.abs(gap) <= limit + rounding ? residuals : failures).push(record);
  };
  for (const [key, actual, reported, tolerance] of accountingLinks(a)) {
    if (mode === 'screen') {
      if (key === 'assets' || key === 'capitalization') check(key, actual, reported, .03);
    } else check(key, actual, reported, tolerance);
  }
  if (mode === 'screen') check('balance', a.equity + a.liabilities, a.assets, .03);
  if (mode === 'moat') {
    check('fcf', a.operating - a.capex, a.displayedFcf, 0);
    if (a.roe !== undefined) check('roe', a.income / ((a.equity + a.priorEquity) / 2), a.roe, .01, true);
  }
  return { failures, residuals };
}
