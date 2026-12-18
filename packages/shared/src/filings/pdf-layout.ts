import { OPS, Util } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFOperatorList, PDFPageProxy, TextContent } from 'pdfjs-dist/types/src/display/api';
import type { FilingBounds, FilingSegment } from '@finagent/core';

// Work in points on the upright crop box until the final viewer rotation.
interface Rect { left: number; top: number; right: number; bottom: number }
interface Span extends Rect { text: string }
interface Grid extends Rect { xs: number[]; ys: number[] }
interface Part extends Span { table?: number; row?: number; column?: number }
export interface Continuation { xs: number[]; unit: string; percentages: number[] }

const height = (r: Rect) => r.bottom - r.top;
const cx = (r: Rect) => (r.left + r.right) / 2;
const cy = (r: Rect) => (r.top + r.bottom) / 2;
function append(a: Span, b: Span) {
  const space = /[a-z]$/i.test(a.text) && /^[a-z]/i.test(b.text) && b.left - a.right > 1;
  a.text += (space ? ' ' : '') + b.text;
  a.left = Math.min(a.left, b.left);
  a.top = Math.min(a.top, b.top);
  a.right = Math.max(a.right, b.right);
  a.bottom = Math.max(a.bottom, b.bottom);
}

function rotate(rect: Rect, width: number, h: number, rotation: number): FilingBounds {
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  const x = clamp(rect.left / width), y = clamp(rect.top / h);
  const right = clamp(rect.right / width), bottom = clamp(rect.bottom / h);
  const w = right - x, size = bottom - y;
  switch (rotation) {
    case 90: return { x: 1 - bottom, y: x, width: size, height: w };
    case 180: return { x: 1 - right, y: 1 - bottom, width: w, height: size };
    case 270: return { x: y, y: 1 - right, width: size, height: w };
    default: return { x, y, width: w, height: size };
  }
}

function textLines(content: TextContent, view: ReturnType<PDFPageProxy['getViewport']>) {
  const spans: Span[] = [];
  for (const item of content.items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const [a, b, c, d, x, y] = Util.transform(view.transform, item.transform);
    const size = Math.hypot(c, d);
    const length = item.width * view.userUnit;
    if (!(size > 0 && length > 0)) continue;
    const ascent = content.styles[item.fontName]?.ascent || 0.84;
    const angle = Math.atan2(b, a);
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const left = x + sin * size * ascent, top = y - cos * size * ascent;
    const ax = cos * length, ay = sin * length, bx = -sin * size, by = cos * size;
    const span = {
      left: left + Math.min(0, ax) + Math.min(0, bx), right: left + Math.max(0, ax) + Math.max(0, bx),
      top: top + Math.min(0, ay) + Math.min(0, by), bottom: top + Math.max(0, ay) + Math.max(0, by),
      text: item.str.trim(),
    };
    if (span.left < view.width && span.right > 0 && span.top < view.height && span.bottom > 0) spans.push(span);
  }
  spans.sort((a, b) => cy(a) - cy(b));
  const lines: Span[][] = [];
  for (const span of spans) {
    const line = lines.at(-1);
    if (line && cy(span) - cy(line[0]) <= Math.min(height(line[0]), height(span)) * .45) line.push(span);
    else lines.push([span]);
  }
  for (const line of lines) line.sort((a, b) => a.left - b.left);
  return lines;
}

function unique(values: number[]) {
  return values.sort((a, b) => a - b).filter((v, i, sorted) => !i || v - sorted[i - 1] > 2);
}

// PDF.js provides the tight path bounds as the third constructPath argument.
// Require two outer rules and interior separators, so ordinary underlines
// and single-column callout boxes stay in the paragraph stream.
function ruledTables(ops: PDFOperatorList, initial: number[], pageArea: number) {
  const horizontal: Rect[] = [], vertical: Rect[] = [];
  const stack: number[][] = [];
  let matrix = initial;
  for (let i = 0; i < ops.fnArray.length; i++) {
    const args = ops.argsArray[i];
    switch (ops.fnArray[i]) {
      case OPS.save: stack.push(matrix); break;
      case OPS.restore: matrix = stack.pop() ?? initial; break;
      case OPS.transform: matrix = Util.transform(matrix, args); break;
      // Text hidden behind a scan or drawn in invisible mode is not an
      // independently verified transcription. Require visual confirmation.
      case OPS.setTextRenderingMode:
        if ((args[0] & 3) === 3) return null;
        break;
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
        if (Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]) > pageArea * .6) return null;
        break;
      case OPS.constructPath: {
        const box = args[2];
        if (!box || args[0] === OPS.endPath) break;
        const [a, b, c, d, e, f] = matrix;
        const x = a * box[0] + c * box[1] + e, y = b * box[0] + d * box[1] + f;
        const x2 = a * box[2] + c * box[3] + e, y2 = b * box[2] + d * box[3] + f;
        const line = { left: Math.min(x, x2), top: Math.min(y, y2), right: Math.max(x, x2), bottom: Math.max(y, y2) };
        if (Math.abs(x2 - x) < 2 && height(line) >= 7) vertical.push(line);
        if (height(line) < 2 && Math.abs(x2 - x) >= 20) horizontal.push(line);
        // Highly detailed illustrations are not table grids.
        if (horizontal.length + vertical.length > 2000) return null;
      }
    }
  }
  const tables: Grid[] = [];
  for (const edge of vertical.sort((a, b) => height(b) - height(a))) {
    const { top, bottom } = edge;
    if (height(edge) < 15 || tables.some(grid => top >= grid.top - 2 && bottom <= grid.bottom + 2 &&
        cx(edge) >= grid.left && cx(edge) <= grid.right)) continue;
    const outer = vertical.filter(v => Math.abs(v.top - top) < 2 && Math.abs(v.bottom - bottom) < 2).map(cx);
    if (outer.length < 2) continue;
    const left = Math.min(...outer), right = Math.max(...outer);
    const xs = unique(vertical.filter(v => v.top >= top - 2 && v.bottom <= bottom + 2 &&
      cx(v) >= left && cx(v) <= right).map(cx));
    const ys = unique([top, bottom, ...horizontal.filter(h => cy(h) > top && cy(h) < bottom &&
      h.left <= right && h.right >= left && h.right - h.left >= (right - left) * .5).map(cy)]);
    if (xs.length >= 3 && ys.length >= 3) tables.push({ left, top, right, bottom, xs, ys });
    if (tables.length > 64) break;
  }
  return tables.sort((a, b) => a.top - b.top);
}

function splitLine(line: Span[]) {
  const cells: Span[] = [];
  for (const span of line) {
    const last = cells.at(-1);
    if (last && span.left - last.right < height(span) * 1.25) append(last, span);
    else cells.push({ ...span });
  }
  return cells;
}

function printedNumber(line: Span[], width: number, h: number) {
  const first = line[0];
  if (cy(first) < .89 * h && cy(first) > .07 * h) return;
  const label = line.map(s => s.text).join('').replace(/\s/g, '');
  const match = /^(?:[-—]|第)?(\d{1,4})(?:页)?(?:(?:[/／]|[，,]?共)(\d{1,4})页?)?[-—]?$/.exec(label);
  if (!match || Number(match[1]) < 1 || (!match[2] && !label.includes('页') &&
      (Number(match[1]) > 800 || Math.abs(cx(first) - width / 2) > width * .16))) return;
  return { printedPage: Number(match[1]), printedTotal: match[2] ? Number(match[2]) : undefined };
}

const amountUnit = /(?:^|[^制])单位[:：]?(?:人民币)?(亿元|万元|千元|元\/股|元|万股|股|个|人|吨|[%％])/;
function unitOf(text: string) {
  return amountUnit.exec(text.replace(/\s/g, ''))?.[1];
}

function locate(lines: Span[][], grids: Grid[], width: number) {
  const parts: Part[] = [];
  const cells = new Map<string, Part>();
  let fallbackIndex = grids.length, previous: Span[] | undefined, fallbackRow = 0;
  for (const line of lines) {
    const grid = grids.find(g => cy(line[0]) >= g.top && cy(line[0]) <= g.bottom &&
      line.some(s => cx(s) >= g.left && cx(s) <= g.right));
    if (grid) {
      previous = undefined;
      const table = grids.indexOf(grid) + 1;
      for (const span of line) {
        const row = grid.ys.findIndex(y => y > cy(span));
        const column = grid.xs.findIndex(x => x > cx(span));
        if (row <= 0 || column <= 0) { parts.push({ ...span }); continue; }
        const key = [table, row, column].join('-');
        const cell = cells.get(key);
        if (cell) append(cell, span);
        else {
          const part = { ...span, table, row, column };
          cells.set(key, part);
          parts.push(part);
        }
      }
      continue;
    }

    // Borderless statements often use text positions alone. Avoid treating
    // ordinary spaces or a right-aligned unit annotation as a new column.
    const runs = splitLine(line);
    if (runs.length >= 2 && !unitOf(runs.map(run => run.text).join('')) &&
        (runs.some(run => /^[(（\-−+]?\d/.test(run.text)) || /项目|科目|指标|名称|本期|期末/.test(runs[0].text))) {
      if (!previous || cy(runs[0]) - cy(previous[0]) > height(runs[0]) * 3 ||
          Math.abs(previous[0].left - runs[0].left) > width * .1) {
        fallbackIndex++;
        fallbackRow = 0;
      }
      fallbackRow++;
      runs.forEach((run, i) => parts.push({ ...run, table: fallbackIndex, row: fallbackRow, column: i + 1 }));
      previous = runs;
      continue;
    }
    previous = undefined;
    const last = parts.at(-1);
    const start = runs[0];
    if (last && !last.table && runs.length === 1 && last.right - last.left > width * .58 &&
        !/[。！？：:]$/.test(last.text) && !unitOf(last.text) && !unitOf(start.text) &&
        start.top - last.bottom < height(start) * 1.15 && Math.abs(start.left - last.left) <= height(start) * 2.5) {
      append(last, start);
    } else parts.push(...runs);
  }
  return parts;
}

// A borderless balance sheet can be split into several tables by a single
// empty item or a section heading. Reattach the printed unit only to complete
// rows aligned with the first pair of amounts. Never infer the currency.
export function restoreBalanceUnits(segments: FilingSegment[]) {
  let header: FilingSegment | undefined;
  let columns: number[] | undefined;
  let page = 0;
  const right = (s: FilingSegment) => s.bounds.x + s.bounds.width;
  const amount = /^[-−]?[\d,]+(?:\.\d+)?$/;
  for (const [i, label] of segments.entries()) {
    const text = label.text.replace(/\s/g, '');
    const current = segments[i + 1], opening = segments[i + 2];
    if (label.page > page + 1 || (label.kind === 'paragraph' && /(?:^|[^制])单位[:：]/.test(text)) ||
        /(?:资产负债表|利润表|现金流量表)$/.test(text) || /^(项目|科目)$/.test(text)) {
      header = undefined;
      columns = undefined;
    }
    page = label.page;
    if (label.column !== 1 || current?.column !== 2 || opening?.column !== 3 ||
        [current, opening].some(s => s.page !== page || s.table !== label.table || s.row !== label.row) ||
        segments[i + 3]?.column === 4) continue;
    if (text === '项目' && label.row === 1 && label.unit && /^(?:千元|元|万元|亿元)$/.test(label.unit) &&
        current.text.replace(/\s/g, '') === '期末余额' && opening.text.replace(/\s/g, '') === '期初余额') {
      header = label;
      continue;
    }
    if (!header || page - header.page > 8 || !amount.test(current.text) || !amount.test(opening.text)) continue;
    const edges = [label.bounds.x, right(current), right(opening)];
    if (!columns) {
      if (page !== header.page || current.bounds.x <= right(header) || right(current) >= opening.bounds.x) continue;
      columns = edges;
    }
    const anchors = columns;
    if (edges.some((x, j) => Math.abs(x - anchors[j]) > .005)) continue;
    for (const cell of [label, current, opening]) cell.unit ??= header.unit;
  }
}

export async function extractLayout(page: PDFPageProxy, content: TextContent, prior?: Continuation) {
  const view = page.getViewport({ scale: 1, rotation: 0 });
  const { width, height: h } = view;
  const lines = textLines(content, view);
  let printedPage: number | undefined, printedTotal: number | undefined;
  const body = lines.filter(line => {
    const number = printedNumber(line, width, h);
    if (!number) return true;
    ({ printedPage, printedTotal } = number);
    return false;
  });
  const segments: FilingSegment[] = [];
  let continuation: Continuation | undefined;
  const text = body.flat().map(s => s.text).join('');
  // Never make page furniture, empty image scans or damaged glyph maps citable.
  if (!body.some(line => cy(line[0]) > .07 * h && cy(line[0]) < .93 * h) ||
      !/[\p{L}\p{N}]/u.test(text) || /\p{Cc}/u.test(text) ||
      (text.match(/[\uFFFD\uE000-\uF8FF]/g)?.length ?? 0) > .12 * text.length) {
    return { printedPage, printedTotal, segments, continuation };
  }
  const grids = ruledTables(await page.getOperatorList(), view.transform, width * h);
  if (!grids) return { printedPage, printedTotal, segments, continuation };
  const parts = locate(body, grids, width);
  const rowUnits = new Map<string, string>();
  const percentageColumns = new Map<number, number[]>();
  for (const part of parts) {
    if (!part.table) continue;
    const compact = part.text.replace(/\s/g, '');
    const override = /[（(](元\/股|元|千元|万元|亿元|股|%|％)[）)]/.exec(compact)?.[1];
    if (part.column === 1 && override) rowUnits.set(part.table + '-' + part.row, override);
    if (part.row === 1 && part.column && /[%％]/.test(part.text)) {
      const cols = percentageColumns.get(part.table) ?? [];
      cols.push(part.column);
      percentageColumns.set(part.table, cols);
    }
  }

  let activeTable: number | undefined, marker: Part | undefined, unit: string | undefined;
  let percentages: number[] = [];
  for (const part of parts) {
    if (!part.table && unitOf(part.text)) marker = part;
    if (part.table !== activeTable) {
      activeTable = part.table;
      unit = undefined;
      percentages = activeTable ? percentageColumns.get(activeTable) ?? [] : [];
      const grid = activeTable && grids[activeTable - 1];
      if (activeTable && marker && part.top - marker.bottom < 90) unit = unitOf(marker.text);
      else if (grid && prior && grid.top < .16 * h && grid.xs.length === prior.xs.length &&
          grid.xs.every((x, i) => Math.abs(prior.xs[i] - x) < 3)) {
        unit = prior.unit;
        percentages = prior.percentages;
      }
      if (activeTable) marker = undefined;
      if (grid && grid.bottom > h * .86 && unit) continuation = { xs: grid.xs, unit, percentages };
    }
    const bounds = rotate(part, width, h, page.rotate);
    if (!(bounds.width > 0 && bounds.height > 0)) continue;
    const paragraph = segments.length + 1;
    const segment: FilingSegment = {
      id: 'p' + page.pageNumber + '-s' + paragraph,
      page: page.pageNumber, printedPage, paragraph,
      kind: part.table ? 'cell' : 'paragraph', text: part.text, bounds,
    };
    if (part.table && part.column) {
      segment.table = part.table;
      segment.row = part.row;
      segment.column = part.column;
      const rowUnit = rowUnits.get(part.table + '-' + part.row);
      segment.unit = percentages.includes(part.column) || /[%％]$/.test(part.text) ? '%' : rowUnit ?? unit;
    } else segment.unit = unitOf(part.text);
    segments.push(segment);
  }
  return { printedPage, printedTotal, segments, continuation };
}
