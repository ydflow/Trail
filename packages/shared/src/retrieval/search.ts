import { createRequire } from 'node:module';
import type { FilingHit, FilingQuery, FilingSegment, KeywordSearch } from '@finagent/core';
import type { FilingSource } from '../filings/facts.ts';
import { validateMetadata, visibleFrom } from '../filings/validation.ts';

const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
// Only these abbreviations identify a specific financial statement line.
// Nearby concepts (e.g. 预收款项 and 合同负债) remain discovery hints only.
const accounts = [
  { short: '营收', fields: ['营业收入'] },
  { short: '销售收现', fields: ['销售商品、提供劳务收到的现金'] },
  { short: '经营现金流', fields: ['经营活动产生的现金流量净额'] },
  { short: '归母净利润', fields: ['归属于上市公司股东的净利润', '归属于母公司股东的净利润'] },
];

/** Only a single, current amount. Comparisons, growth, other periods and
 * compound questions can still be searched, but can't use a literal answer. */
export function directAmount(query: string) {
  const text = normalize(query);
  const subject = text
    .replace(/^(?:请问|请|仅查|查询|查|列出|读取|给出|这份|原始|财务|报表|财报|披露|现金流量表|利润表|中|的|本报告期|本期|当期|本年度|本年|年度)+/u, '')
    .replace(/(?:请)?(?:按|根据)原表(?:抄录|列出|回答)$/u, '')
    .replace(/(?:金额|数值|列示|一共|多少|的|是|为|元)+$/u, '');
  const account = accounts.find(a => a.short === subject || a.fields.some(field => normalize(field) === subject));
  if (account) return { ...account, annual: /本年|年度/.test(text), yuan: text.includes('元') };
}

function findTerm(text: string, term: string) {
  // 营收 can straddle two words in 经营收益 or 主营收入.
  return term === '营收' ? text.search(/(?<![经主自联兼代])营收(?![益入])/) : text.indexOf(term);
}
const containsTerm = (text: string, term: string) => findTerm(text, term) >= 0;

const EXCERPT_LIMIT = 260;
const EXCERPT_LEAD = 80;
const graphemes = new Intl.Segmenter('zh-CN', { granularity: 'grapheme' });

/** At most EXCERPT_LIMIT UTF-16 units of the original text. The opening is kept
 * when it shows the first matched term, otherwise the window moves to that term. */
function excerptAround(text: string, terms: string[]) {
  if (text.length <= EXCERPT_LIMIT) return text;
  // Terms match the normalized text, so remember where each of its units comes from.
  let normalized = '';
  const from: number[] = [], to: number[] = [];
  for (const { segment, index } of terms.length ? graphemes.segment(text) : []) {
    const plain = normalize(segment);
    normalized += plain;
    for (let i = 0; i < plain.length; i++) {
      from.push(index);
      to.push(index + segment.length);
    }
  }
  const match = terms.map(term => ({ term, at: findTerm(normalized, term) }))
    .filter(({ at }) => at >= 0).sort((a, b) => a.at - b.at || b.term.length - a.term.length)[0];
  let start = 0;
  if (match && to[match.at + match.term.length - 1] > EXCERPT_LIMIT) {
    start = Math.max(0, Math.min(from[match.at] - EXCERPT_LEAD, text.length - EXCERPT_LIMIT));
  }
  let end = start + EXCERPT_LIMIT;
  // Never cut through a surrogate pair.
  if (/^[\uDC00-\uDFFF]/.test(text.slice(start))) start++;
  if (/^[\uDC00-\uDFFF]/.test(text.slice(end))) end--;
  return text.slice(start, end);
}

const vocabulary = [
  ...accounts.map(({ short, fields }) => [normalize(fields[0]), short, ...fields.slice(1).map(normalize)]),
  ['合同负债', '预收款项', '预收款'], ['营业成本'], ['销售费用'],
  ['存货', '库存'], ['应收账款'], ['应付账款'], ['货币资金'], ['合同资产'], ['研发费用'],
  ['净利润'], ['数字营销平台', '营销平台'], ['付款条件'], ['资产负债率'], ['毛利率'],
];
const segmenter = new Intl.Segmenter('zh-CN', { granularity: 'word' });
const words = (text: string) => [...segmenter.segment(text)].filter(x => x.isWordLike)
  .map(x => normalize(x.segment)).filter(w => w.length > 1 && w.length <= 48 && /\p{L}/u.test(w));
const unique = (list: string[]) => [...new Set(list)];
const ignore = /^(?:报告|公司|季度|两期|多少|分别|情况|变化|核对|怎么|什么|查询|是否|财报|最新|有何|请问|对比|请查|有关|说明|主要|本期|累计|单季|期末|条款|披露)$/;

function analyze(request: FilingQuery, files: FilingSource[]) {
  let text = normalize(request.query).replaceAll(normalize(request.symbol), '').replaceAll(request.symbol.slice(0, 6), '');
  const aliases = new Set<string>();
  const companies = new Set<string>();
  for (const file of files) {
    const name = /^([\p{Script=Han}]{2,24}?)股份有限公司/u.exec(normalize(file.segments[0]?.text ?? ''))?.[1];
    if (name) {
      companies.add(name + '股份有限公司');
      aliases.add(name + '股份有限公司');
      aliases.add(name);
      if (name.endsWith('酒')) aliases.add(name.slice(0, -1));
      const shortName = file.segments.slice(0, 20).find(s => /(?:证券|股票)简称/.test(s.text));
      const ticker = shortName?.text.split(/(?:证券|股票)简称[：:\s]*/).at(-1)?.trim().split(/\s/)[0];
      if (ticker && ticker.length >= 2 && ticker.length <= 12) aliases.add(normalize(ticker));
    }
  }
  for (const a of [...aliases].sort((a, b) => b.length - a.length)) text = text.replaceAll(a, '');
  if (!text && normalize(request.query)) return { terms: [...companies], expanded: [] };
  const terms: string[] = [], expanded: string[] = [];
  for (const group of vocabulary) {
    const matched = group.filter(term => containsTerm(text, term) &&
      !group.some(longer => longer !== term && longer.includes(term) && text.includes(longer)));
    if (!matched.length) continue;
    for (const term of matched) text = text.replaceAll(term, '');
    terms.push(...matched);
    expanded.push(...group.filter(term => !matched.includes(term)));
  }
  if (!terms.length) terms.push(...words(text).filter(t => !ignore.test(t)));
  return { terms: unique(terms).slice(0, 12), expanded: unique(expanded).slice(0, 12) };
}

/** Apply the scope before aliases, duplicate suppression, tokenization and IDF. */
export function eligible(request: FilingQuery, files: FilingSource[]) {
  const ids = new Set(request.documentIds);
  const cutoff = Math.min(request.cutoffMs ?? Date.now(), Date.now());
  return files.filter(({ document: doc }) => {
    if (!ids.has(doc.id) || doc.access !== 'local-only' || doc.symbol !== request.symbol) return false;
    try { validateMetadata(doc); } catch { return false; }
    return visibleFrom(doc.published) <= cutoff;
  }).sort((a, b) => b.document.published.localeCompare(a.document.published) ||
    a.document.hash.localeCompare(b.document.hash));
}

export interface Bridge {
  words: string[];
  note?: { documentId: string; heading: string };
}

const isNoteHeading = (text: string) => text.replace(/\s/g, '') === '附注';

function* passages(file: FilingSource, cumulative: boolean, bridge?: Bridge) {
  const { segments } = file;
  const headers = new Map<number, string>();
  for (let i = 0; i < segments.length; i++) {
    const first = segments[i];
    if (bridge?.note && (file.document.id !== bridge.note.documentId ||
        !segments.slice(Math.max(0, i - 24), i + 1).reverse().find(s =>
          s.kind === 'paragraph' && /^\s*\d{1,3}、/.test(s.text))?.text.replace(/\s/g, '').startsWith(bridge.note.heading))) continue;
    if (first.kind === 'paragraph') {
      if (/(合并|母公司)(资产负债表|利润表|现金流量表)$/.test(first.text.trim())) headers.clear();
      yield { cell: first, text: first.text };
      continue;
    }
    const row: FilingSegment[] = [first];
    while (i + 1 < segments.length) {
      const next = segments[i + 1];
      if (next.kind !== 'cell' || next.page !== first.page || next.table !== first.table || next.row !== first.row) break;
      row.push(next);
      i++;
    }
    const header = first.row === 1 && row.some(s => isNoteHeading(s.text) ||
      /本报告期|期末余额|本期(?:金额|发生额)|\d{4}年/.test(s.text.replace(/\s/g, '')));
    if (header) {
      headers.clear();
      for (const cell of row) if (cell.column) headers.set(cell.column, cell.text);
    }
    const column = cumulative && row.find(s => /年初至报告期末/.test(headers.get(s.column!) ?? ''));
    // Some statements have a numbered note between the label and amount.
    // Never return the note number as the amount.
    const noted = !header && isNoteHeading(headers.get(2) ?? '');
    const pointer = noted && row.find(s => s.column === 2 && /^\d{1,3}$/.test(s.text.trim()));
    const note = pointer ? pointer.text.trim() + '、' + first.text.replace(/\s/g, '') : undefined;
    const cell = column || row.find(s => s.column === (noted ? 3 : 2) && /\d/.test(s.text)) || first;
    const heading = cell === first ? undefined : headers.get(cell.column!);
    const excerpt = cell === first ? undefined : first.text + ' · ' + cell.text;
    // A missing amount leaves only the label, never the note number or another period's amount.
    const text = noted && cell === first ? first.text : row.map(s => s.text).join(' · ');
    yield { cell, heading, excerpt, note, text };
  }
}

type Ranked = Pick<KeywordSearch, 'terms' | 'expanded' | 'hits' | 'documents' | 'stop'>;

export function rank(request: FilingQuery, sources: FilingSource[], bridge?: Bridge): Ranked {
  const files = eligible(request, sources);
  const { query } = request;
  const empty: Ranked = { terms: [], expanded: [], documents: files.length, hits: [], stop: 'insufficient' };
  if (/私人笔记|个人笔记|历史判断|上次判断|历史研报|我的持仓/.test(query)) return { ...empty, stop: 'outside' };
  if (/股价|市盈率|[Kk]线|行情|实时价格/.test(query) && !/财报|平台|收入|负债|现金|存货|利润|公告/.test(query)) {
    return { ...empty, stop: 'structured' };
  }
  if (!files.length) return empty;
  const { terms, expanded } = bridge
    ? { terms: bridge.words, expanded: [] as string[] } : analyze(request, files);
  if (!terms.length) return empty;
  const tokens = [...terms, ...expanded];
  const rows: Omit<FilingHit, 'score'>[] = [];
  const seen = new Set<string>();
  // Both hosts use their built-in SQLite. A fresh in-memory database means
  // unselected documents cannot change document frequencies or leave cached excerpts.
  const load = createRequire(import.meta.url);
  const Database: typeof import('node:sqlite').DatabaseSync = process.versions.bun
    ? load('bun:sqlite').Database : load('node:sqlite').DatabaseSync;
  const db = new Database(':memory:');
  try {
    db.exec('CREATE VIRTUAL TABLE docs USING fts5(primaryTerms, relatedTerms, body); BEGIN');
    const add = db.prepare('INSERT INTO docs(rowid, primaryTerms, relatedTerms, body) VALUES(?, ?, ?, ?)');
    for (const file of files) {
      const { document, version } = file;
      for (const { cell, text, heading, excerpt, note } of passages(file, /累计|年初至/.test(query), bridge)) {
        const normalized = normalize(text);
        if (!normalized || !/\p{L}/u.test(normalized)) continue;
        // Preserve a row's fiscal context, even when two balances are identical.
        const key = [cell.table && document.period, cell.unit, heading, text.normalize('NFKC').replace(/\s/g, '')].join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        const direct = terms.filter(t => containsTerm(normalized, t) || (bridge?.note && !!cell.table && !!excerpt));
        const related = expanded.filter(t => containsTerm(normalized, t));
        const { page, table, row, column, unit, manual } = cell;
        rows.push({ ref: { documentId: document.id, segmentId: cell.id }, period: document.period,
          version, published: document.published, page, table, row, column, unit, manual, note,
          heading: heading?.slice(0, 72), excerpt: excerptAround(excerpt ?? text, direct.length ? direct : related), related: !direct.length });
        add.run(rows.length, direct.join(' '), related.join(' '), words(text).join(' '));
      }
    }
    db.exec('COMMIT');
    // Rare related terms can have a larger IDF than the requested subject.
    // Prefer the exact subject and let BM25 order each band independently.
    const sql = "SELECT rowid, bm25(docs, 10, 4, 1) AS score FROM docs WHERE docs MATCH ? " +
      "ORDER BY primaryTerms = '', score, rowid LIMIT 6";
    const matches = db.prepare(sql).all(tokens.map(w => '"' + w + '"').join(' OR '));
    const hits = matches.map(m => ({ ...rows[Number(m.rowid) - 1], score: -Number(m.score) }));
    const interpret = /归因|导致|证明|等同|等价|原因|为何|为什么|是否|说明了|意味着|能否|推断|变更|引起|why|cause/i.test(query);
    return { terms, expanded, documents: files.length, hits, stop: hits.length && !interpret ? 'located' : 'insufficient' };
  } finally { db.close(); }
}
