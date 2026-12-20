import type { Element, ElementContent, Root } from 'hast';
import { CITATION_MARKER_START, parseCitationSegments } from '@finagent/core';

function elements(parent: Pick<Root, 'children'>): Element[] {
  return parent.children.filter((child): child is Element => child.type === 'element');
}

/** Interpret markers only inside parsed prose. A citation is an inline sibling
 * of the surrounding text, even in a list item, emphasis or a table cell. */
function formatAnswer(parent: Element) {
  // Leave literals alone and never nest a button inside a link.
  if (['code', 'pre', 'a'].includes(parent.tagName)) return;
  parent.children = parent.children.flatMap((child): ElementContent[] => {
    if (child.type === 'element') formatAnswer(child);
    if (child.type !== 'text' || !child.value.includes(CITATION_MARKER_START)) return [child];
    return parseCitationSegments(child.value).map(part => part.kind === 'text'
      ? { type: 'text', value: part.text }
      : { type: 'element', tagName: 'sup', properties: { dataSourceId: part.sourceId }, children: [] });
  });
  if (parent.tagName === 'table') alignColumns(parent);
  if (parent.children.some(isCitation)) bindCitationTails(parent);
}

function isCitation(node: ElementContent | undefined) {
  return node?.type === 'element' && node.tagName === 'sup' && !!node.properties.dataSourceId;
}

/** An inline button can wrap on its own at the right edge. Keep just the
 * final word/value and punctuation with it, without changing copyable text. */
function bindCitationTails(parent: Element) {
  const parts: ElementContent[] = [];
  const children = parent.children;
  for (let i = 0; i < children.length; i++) {
    const node = children[i];
    if (!isCitation(node)) { parts.push(node); continue; }
    const group: ElementContent[] = [];
    const previous = parts.at(-1);
    if (previous?.type === 'text') {
      const tail = previous.value.match(/(?:\p{Script=Han}{1,4}|[\w+.,%％-]{1,20})[。！？.”’」）)]*[ \t]*$/u);
      if (tail) {
        previous.value = previous.value.slice(0, tail.index);
        if (!previous.value) parts.pop();
        group.push({ type: 'text', value: tail[0] });
      }
    } else if (previous?.type === 'element' && ['strong','em','code','a'].includes(previous.tagName)
      && textOf(previous).length <= 20) {
      parts.pop();
      group.push(previous);
    }
    group.push(node);
    while (isCitation(children[i + 1])) group.push(children[++i]);
    const next = children[i + 1];
    if (next?.type === 'text') {
      const marks = next.value.match(/^[。，、；！？：.”’」）),;:!?]+/u);
      if (marks) {
        group.push({ type: 'text', value: marks[0] });
        next.value = next.value.slice(marks[0].length);
      }
    }
    parts.push({ type: 'element', tagName: 'span', properties: { className: ['whitespace-nowrap'] }, children: group });
  }
  parent.children = parts;
}

function textOf(node: ElementContent): string {
  if (node.type === 'text') return node.value;
  return node.type === 'element' ? node.children.map(textOf).join('') : '';
}

const amount = /^[+-−(]?\s*[¥￥$€£]?\s*\d[\d,]*(?:\.\d+)?\s*(?:[%％]|个百分点|倍|[亿万千][元股]?|元|股|bps?|x)?\)?$/i;
const missing = /^(?:[-—–]+|N\/A|暂无)?$/i;

/** Keep explicit GFM alignment. Infer a column only when *all* its actual
 * values are numbers, allowing blank cells and missing-value dashes. */
function alignColumns(table: Element) {
  const rows = elements(table).flatMap(section => elements(section).map(elements));
  const [head, ...body] = rows;
  if (head?.[0]) head[0].properties.dataTableStart = true;
  head?.forEach((header, index) => {
    if (header.properties.align) return;
    const values = body.map(row => row[index] ? textOf(row[index]).trim() : '').filter(value => !missing.test(value));
    if (!values.length || !values.every(value => amount.test(value))) return;
    for (const row of rows) if (row[index]) row[index].properties.align = 'right';
  });
}

export function rehypeAnswer() {
  return (tree: Root) => {
    for (const node of elements(tree)) formatAnswer(node);
  };
}
