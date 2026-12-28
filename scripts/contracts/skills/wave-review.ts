import { validateSymbol } from '../../../packages/longbridge-tools/src/validator.ts';

type Locale = 'zh-CN' | 'zh-TW' | 'en';
const headings = {
  'zh-CN': ['波浪结构', '动量与市场环境', '综合参考', '个股限制', '结构待确认', '数据不可用', '仅供参考，不构成投资建议。'],
  'zh-TW': ['波浪結構', '動量與市場環境', '綜合參考', '個股限制', '結構待確認', '資料不可用', '僅供參考，不構成投資建議。'],
  en: ['Structure', 'Momentum and market', 'Interpretation', 'Limitations', 'Structure unconfirmed', 'Data unavailable',
    'For reference only. Not investment advice.'],
} as const;

const stages = ['impulse_early', 'impulse_wave3', 'impulse_late', 'top_zone', 'corrective_abc', 'bottom_zone'] as const;
type Stage = typeof stages[number] | 'unconfirmed';
type Risk = 'clear' | 'suspended' | 'resumed' | 'confirmed-fraud' | 'delisted';
export interface Review {
  symbol: string; name: string; dailyBars: number; locale: Locale;
  news: { epoch: number; status: Risk }[];
  counts: [Stage, Stage];
  structure: string; diagram?: string; fibonacci?: [string, number][];
  momentum: string; context: Record<string, string | null>; summary: string; caveat: string;
}

export function waveEligibility({ symbol, name, dailyBars, news }: Review) {
  if (!validateSymbol(symbol) || !Number.isInteger(dailyBars) || dailyBars < 250) return 'invalid history';
  if (/\.(SH|SZ)$/.test(symbol) && /^(?:S?\*?ST)/i.test(name.trim())) return 'special treatment';
  if (!news.length || news.some(n => !Number.isFinite(n.epoch))) return 'verify status';
  const recent = [...news].sort((a, b) => b.epoch - a.epoch).slice(0, 5);
  if (recent.some(item => item.status !== 'clear')) return 'event risk';
}

export function waveReport(review: Review) {
  const reason = waveEligibility(review);
  if (reason) return { reason };
  const { counts, diagram, symbol, caveat, context, fibonacci } = review;
  const [first, second] = counts;
  const agreed = counts.length === 2 && first === second && first !== 'unconfirmed' && stages.includes(first);
  const labels = headings[review.locale];
  const structure = agreed ? review.structure : labels[4];
  const prose = [structure, review.momentum, review.summary, caveat];
  if (!caveat.includes(symbol) || prose.some(s => !s.trim() || /^\s*(?:[-*+] |\d+[.)] |#|[|])/m.test(s))) {
    throw new Error('Expected narrative and a symbol-specific caveat');
  }
  if (agreed && (!diagram || !/^[\x20-\x7e\n]+$/.test(diagram) || !/[\\/]/.test(diagram) || diagram.includes('\x60'))) {
    throw new Error('Expected ASCII diagram');
  }
  const cell = (s: string) => s.replace(/[|\r\n]/g, ' ').trim() || labels[5];
  const table = (entries: [string, string][]) => entries.length ? ['| | |', '|---|---|',
    ...entries.map(([k, v]) => '| ' + cell(k) + ' | ' + cell(v) + ' |')].join('\n') : '';
  const parts: string[] = ['## ' + labels[0], structure];
  if (agreed) {
    parts.push('\x60\x60\x60\n' + diagram + '\n\x60\x60\x60');
    if (fibonacci?.length) parts.push(table(fibonacci.map(([k, v]) => [k, Number.isFinite(v) ? String(v) : labels[5]])));
  }
  parts.push('## ' + labels[1], review.momentum, table(Object.entries(context).map(([k, v]) => [k, v ?? labels[5]])),
    '## ' + labels[2], review.summary, '## ' + labels[3], caveat, labels[6]);
  return { agreed, stage: agreed ? first : 'unconfirmed', text: parts.filter(Boolean).join('\n\n') };
}

if (import.meta.main) {
  const result = waveReport(await Bun.file(process.argv[2]!).json());
  if (result.reason) throw new Error(result.reason);
  console.log(result.text);
}
