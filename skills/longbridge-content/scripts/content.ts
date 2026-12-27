const cues = {
  regulatory: /\b(sec|fine|lawsuit)\b|证监会|调查|处罚|罚款/i,
  financial: /\b(buyback|split|dividend)\b|增发|回购|股权激励/i,
  strategic: /\b(acquisition|partnership|launch)\b|收购|拆分|新产品|合作/i,
  catalyst: /\b(earnings|revenue|guidance|eps)\b|财报|营收|利润/i,
  opinion: /\b(upgrade|downgrade|analyst)\b|评级|目标价/i,
};

export type Bucket = keyof typeof cues | 'other';

// For labelled, single-event fixtures. Ambiguous headlines still require the article.
export function newsBucket(headline: string): Bucket | undefined {
  const matches = (Object.keys(cues) as (keyof typeof cues)[]).filter(k => cues[k].test(headline));
  return matches.length > 1 ? undefined : matches[0] ?? 'other';
}

export function webFallback(now: number, dates: readonly number[], missingEvent = false) {
  if (missingEvent) return 'breaking';
  if (!dates.length) return 'empty';
  if (!Number.isFinite(now) || dates.some(t => !Number.isFinite(t) || t > now)) return 'check-dates';
  return now - Math.max(...dates) > 7 * 86_400_000 ? 'stale' : 'current';
}

export interface NewsDigest {
  source: 'longbridge' | 'web';
  groups: Partial<Record<Bucket, string[]>>;
  dates: number[];
  summary: string;
  disclaimer: string;
  webReason?: 'empty' | 'stale' | 'breaking';
}

export function digestIssues(digest: NewsDigest, now: number, missingEvent = false) {
  const errors: string[] = [];
  const keys = Object.keys(digest.groups);
  const entries = Object.values(digest.groups).flat();
  if (keys.some(k => !Object.hasOwn(cues, k) && k !== 'other')) errors.push('bucket');
  if (Object.values(digest.groups).some(g => !g.length || g.some(x => !x.trim()))) errors.push('empty group');
  if (digest.source === 'longbridge' && entries.length !== digest.dates.length) errors.push('count');
  const reason = webFallback(now, digest.dates, missingEvent);
  if (digest.source === 'web' && digest.webReason !== reason) errors.push('attribution');
  if (!digest.summary.trim() || [...digest.summary].length > 100) errors.push('summary');
  if (!/(?:不构成投资建议|不構成投資建議|not investment advice)[。.!！]?$/i.test(digest.disclaimer.trim())) errors.push('disclaimer');
  return errors;
}
