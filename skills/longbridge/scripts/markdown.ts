// Read the public news and symbol formats offline. Never follow links or evaluate Markdown.
export const locales = ['en', 'zh-CN', 'zh-HK'] as const;
type Locale = typeof locales[number];

const labels = {
  revenueYoY: ['Revenue YoY', '营业收入同比', '營業收入同比'],
  netProfitYoY: ['Net Profit YoY', '净利润同比', '凈利潤同比', '淨利潤同比'],
  marketCap: ['Market Cap', '市值'],
  roe: ['ROE', '净资产收益率（ROE）', '凈資產收益率（ROE）', '淨資產收益率（ROE）'],
  grossMargin: ['Gross Margin', '毛利率'],
};
type Metric = keyof typeof labels;

function table(body: string) {
  const metrics: Partial<Record<Metric, string | null>> = {};
  for (const row of body.matchAll(/^\|([^|\n]+)\|([^|\n]*)\|/gm)) {
    const key = (Object.keys(labels) as Metric[]).find(k => labels[k].includes(row[1]!.trim()));
    const value = row[2]!.trim();
    if (!key || !value || /^(?:--?|—|n\/a)$/i.test(value)) continue;
    metrics[key] = key in metrics && metrics[key] !== value ? null : value;
  }
  return metrics;
}

function timestamp(s: string) {
  if (!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(s) ||
      !Number.isFinite(Date.parse(s)) || new Date(s.slice(0, 10)).toISOString().slice(0, 10) !== s.slice(0, 10)) {
    throw new Error('Missing or invalid ISO timestamp');
  }
  return s;
}

export function readPage(markdown: string) {
  const text = markdown.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n');
  const end = text.indexOf('\n---\n', 4);
  if (!text.startsWith('---\n') || end < 0) throw new Error('Missing page metadata');
  const header = text.slice(4, end);
  const fields = new Map<string, string>();
  for (const match of header.matchAll(/^(title|description|locale|url|type|symbol|datetime):[ \t]*(.*)$/gm)) {
    const key = match[1]!;
    if (fields.has(key)) throw new Error('Duplicate ' + key);
    const value = match[2]!.trim();
    fields.set(key, value.startsWith('"') ? JSON.parse(value) : value);
  }
  const get = (key: string) => {
    const value = fields.get(key);
    if (!value?.trim()) throw new Error('Missing ' + key);
    return value;
  };
  const locale = get('locale') as Locale;
  const url = get('url');
  const type = get('type');
  const prefix = 'https://longbridge.com/' + locale + '/';
  const page = url.slice(prefix.length);
  if (!locales.includes(locale) || !url.startsWith(prefix)) throw new Error('Unexpected language or host');
  if (type === 'Symbol') {
    if (!/^quote\/[A-Z0-9.-]+\.[A-Z]{2,4}\.md$/.test(page) || page !== 'quote/' + get('symbol') + '.md') {
      throw new Error('Symbol mismatch');
    }
  } else if (type !== 'News' || !/^news(?:\/\d+)?\.md$/.test(page)) {
    throw new Error('Unknown page');
  }

  const translations: Partial<Record<Locale, string>> = {};
  for (const [, lang, link] of header.matchAll(/^ +- \[(en|zh-CN|zh-HK)\]\(([^)\n]+)\)[ \t]*$/gm)) {
    if (link === 'https://longbridge.com/' + lang + '/' + page) translations[lang as Locale] = link;
  }
  const common = { title: get('title'), datetime: timestamp(get('datetime')), locale, url, translations };
  return type === 'Symbol'
    ? { ...common, type: 'Symbol' as const, symbol: get('symbol'), metrics: table(text.slice(end + 5)) }
    : { ...common, type: 'News' as const, description: get('description') };
}
