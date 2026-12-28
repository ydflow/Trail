import type { AgentSessionSnapshot } from '@finagent/core';

export type FinanceIntent = 'quote' | 'kline' | 'portfolio' | 'portfolio_risk' | 'intraday' | 'unsupported';

export interface RoutedIntent {
  intent: FinanceIntent;
  text: string;
  symbol?: string;
}

// Optional single-letter class segment keeps share classes such as BRK.B.US whole.
const SYMBOL_REGEX = /\b[A-Z0-9]{1,6}(?:\.[A-Z])?\.(US|HK|SG|SH|SZ|HAS)\b/i;
const UNSUPPORTED_CONTENT = [
  '当前 MVP 支持：',
  '',
  '- 个股查询：quote/行情/价格、K-line/K线、分时。请带上标的代码，例如 600519.SH 或 300750.SZ。可以试试「600519.SH 分时」。',
  '- 组合查询：portfolio/持仓/组合、组合风险，无需标的代码。可以试试「分析我的组合风险」。',
  '',
  '分时和持仓数据需要先连接长桥。',
].join('\n');

export function routeFinanceIntent(
  message: string,
  session?: AgentSessionSnapshot
): RoutedIntent {
  const text = message.trim();
  const normalized = text.toLowerCase();
  const explicitSymbol = extractSymbol(text);
  const symbol = explicitSymbol ?? session?.recentSymbols[0];

  if (hasAny(text, ['risk', '风险', '波动', 'volatility']) && hasAny(text, ['portfolio', '持仓', '组合'])) {
    return { intent: 'portfolio_risk', text };
  }

  if (hasAny(text, ['portfolio', '持仓', '组合'])) {
    return { intent: 'portfolio', text };
  }

  if (symbol && (normalized.includes('intraday') || text.includes('分时'))) {
    return { intent: 'intraday', text, symbol };
  }

  if (
    symbol &&
    (normalized.includes('kline') ||
      normalized.includes('k-line') ||
      normalized.includes('chart') ||
      text.includes('K线') ||
      text.includes('k线') ||
      text.includes('走势'))
  ) {
    return { intent: 'kline', text, symbol };
  }

  if (symbol && hasAny(text, ['quote', '行情', '价格', '多少钱', 'price', '股价', '报价'])) {
    return { intent: 'quote', text, symbol };
  }

  return { intent: 'unsupported', text };
}

export function unsupportedFinanceMessage() {
  return UNSUPPORTED_CONTENT;
}

export function extractSymbol(text: string) {
  return toHalfWidthSymbolChars(text).match(SYMBOL_REGEX)?.[0].toUpperCase();
}

// Chinese input methods can type codes as ６００５１９．ＳＨ. Only letters, digits and the full stop are
// mapped, so other full-width punctuation keeps acting as a boundary.
function toHalfWidthSymbolChars(text: string) {
  return text.replace(/[０-９Ａ-Ｚａ-ｚ．]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0));
}

function hasAny(text: string, needles: string[]) {
  const normalized = text.toLowerCase();
  return needles.some((needle) => normalized.includes(needle.toLowerCase()));
}
