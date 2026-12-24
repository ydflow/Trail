import { expect, test } from 'bun:test';
import { parseFilingPdf } from './pdf';

// Encode a minimal, deterministic Chinese PDF using an actual predefined CMap.
function makePdf(pages: string[], rotation = 0) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + 2 * i} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [4 0 R] >>',
    '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 4 >> ' +
      '/FontDescriptor << /Type /FontDescriptor /FontName /STSong-Light /Flags 4 /FontBBox [0 -200 1000 900] ' +
      '/Ascent 840 /Descent -160 /StemV 80 /ItalicAngle 0 /CapHeight 700 >> >>',
  ];
  for (const content of pages) {
    objects.push(
      `<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 3 0 R >> >> /Rotate ${rotation} /MediaBox [0 0 600 800] /Contents ${objects.length + 2} 0 R >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    );
  }
  let pdf = '%PDF-1.7\n';
  const offsets = objects.map((obj, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${obj}\nendobj\n`;
    return offset.toString().padStart(10, '0') + ' 00000 n \n';
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.join('')}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

function at(x: number, y: number, text: string) {
  return `BT /F1 12 Tf ${x} ${y} Td <${Buffer.from(text, 'utf16le').swap16().toString('hex')}> Tj ET\n`;
}

test('keeps Chinese text, page gaps, table coordinates and units tied to the actual PDF page', async () => {
  const bytes = makePdf([
    at(40, 680, '合同负债主要为预收货款。') + at(285, 22, '1 / 3'),
    at(40, 700, '单位：万元') + at(40, 670, '项目') + at(300, 670, '本期') + at(460, 670, '上期') +
      at(40, 650, '合同负债') + at(300, 650, '68.00') + at(460, 650, '100.00') + at(285, 22, '3 / 3'),
  ]);
  const progress: number[][] = [];
  const result = await parseFilingPdf(bytes, { onProgress: (page, total) => progress.push([page, total]) });
  expect(progress).toEqual([[0, 2], [1, 2], [2, 2]]);
  expect(result.pages.map(page => page.printedPage)).toEqual([1, 3]);
  expect(result.warnings).toContain('FILING_PAGE_GAP');
  expect(result.segments[0]).toMatchObject({ text: '合同负债主要为预收货款。', page: 1, kind: 'paragraph' });
  const amount = result.segments.find(segment => segment.text === '68.00');
  expect(amount).toMatchObject({ page: 2, printedPage: 3, kind: 'cell', table: 1, row: 2, column: 2, unit: '万元' });
  expect(amount?.bounds.x).toBeCloseTo(.5, 2);
  expect(amount?.bounds.y).toBeCloseTo(.175, 2);
  expect(bytes.length).toBeGreaterThan(0);
});

test('rotated pages use the same top-left coordinate system as the PDF viewer', async () => {
  const bytes = makePdf([at(120, 600, '合同负债') + at(284, 23, '第6页')], 90);
  const { pages, segments, warnings } = await parseFilingPdf(bytes);
  expect(pages[0]).toMatchObject({ width: 800, height: 600, page: 1, printedPage: 6 });
  expect(warnings).toEqual([]);
  expect(segments).toHaveLength(1);
  const { bounds } = segments[0]!;
  expect(bounds.x).toBeCloseTo(.75, 2);
  expect(bounds.y).toBeCloseTo(.2, 2);
  expect(bounds.width).toBeCloseTo(.015, 3);
  expect(bounds.height).toBeCloseTo(.08, 3);
});

function grid(top: number) {
  const rows = [top, top - 30, top - 60].map(y => '40 ' + y + ' m 550 ' + y + ' l S');
  const cols = [40, 265, 430, 550].map(x => x + ' ' + top + ' m ' + x + ' ' + (top - 60) + ' l S');
  return 'q 0.5 w ' + [...rows, ...cols].join(' ') + ' Q\n';
}

test('ruled tables keep empty cells, wrapped headers, percentages and continued units', async () => {
  const bytes = makePdf([
    at(40, 135, '单位：元 币种：人民币') + grid(110) +
      at(45, 90, '项目') + at(285, 90, '本期') + at(440, 98, '变动幅度') + at(440, 85, '（%）') +
      at(45, 60, '营业收入') + at(290, 60, '1,234.56') + at(462, 60, '2.51'),
    grid(730) + at(45, 710, '应收票据') + at(440, 710, '-5.31') +
      at(45, 680, '合同负债') + at(320, 680, '639.25'),
    at(40, 600, '备忘') + grid(550) + at(45, 530, '项目') + at(290, 530, '本期') +
      at(45, 500, '其他收入') + at(290, 500, '598.32'),
  ]);
  const { segments } = await parseFilingPdf(bytes);
  const find = (text: string) => segments.find(s => s.text === text);
  expect(find('变动幅度（%）')).toMatchObject({ kind: 'cell', row: 1, column: 3 });
  expect(find('2.51')).toMatchObject({ page: 1, column: 3, row: 2, unit: '%' });
  expect(find('1,234.56')).toMatchObject({ page: 1, column: 2, row: 2, unit: '元' });
  expect(find('-5.31')).toMatchObject({ page: 2, column: 3, row: 1, unit: '%' });
  expect(find('639.25')).toMatchObject({ page: 2, column: 2, row: 2, unit: '元' });
  expect(find('598.32')?.unit).toBeUndefined();
  expect(new Set(segments.map(s => s.id)).size).toEqual(segments.length);
});

test('an image-only or blank page has no citable text, even with a footer', async () => {
  const image = 'q 490 0 0 640 55 80 cm BI /W 1 /H 1 /CS /G /BPC 8 ID A EI Q\n';
  const { pages, warnings, segments } = await parseFilingPdf(makePdf([
    at(40, 620, '本页仅供校核。'), image + at(284, 22, '2 / 3'), '',
  ]));
  expect(pages.map(page => page.status)).toEqual(['text', 'needs_review', 'needs_review']);
  expect(warnings).toEqual(['FILING_REVIEW_REQUIRED']);
  expect(segments.map(s => s.page)).toEqual([1]);
});

test('refuses malformed, truncated and oversized input before indexing', async () => {
  const bytes = makePdf([at(45, 701, '测试')]);
  await expect(parseFilingPdf(new Uint8Array(32 * 1024 * 1024 + 1))).rejects.toThrow('FILING_PDF_TOO_LARGE');
  await expect(parseFilingPdf(bytes.subarray(0, -12))).rejects.toThrow('FILING_PDF_INVALID');
  const damaged = new TextEncoder().encode('%PDF-1.6\ninvalid object\n%%EOF');
  await expect(parseFilingPdf(damaged)).rejects.toThrow('FILING_PDF_INVALID');
});

test('cancellation before or during parsing does not return partially indexed pages', async () => {
  const bytes = makePdf([at(40, 640, '第一页'), at(40, 640, '第二页')]);
  const stop = new AbortController();
  const progress: number[] = [];
  await expect(parseFilingPdf(bytes, {
    signal: stop.signal,
    onProgress(page) {
      progress.push(page);
      if (page === 1) stop.abort();
    },
  })).rejects.toThrow('FILING_CANCELLED');
  expect(progress).toEqual([0, 1]);
  await expect(parseFilingPdf(bytes, { signal: stop.signal })).rejects.toThrow('FILING_CANCELLED');
});

test('invisible text and image scans with an unverified OCR layer require manual review', async () => {
  const scan = 'q 560 0 0 740 20 30 cm BI /W 1 /H 1 /CS /G /BPC 8 ID A EI Q\n';
  const hidden = at(40, 600, '不可见文字').replace('BT ', 'BT 3 Tr ');
  const { pages, segments } = await parseFilingPdf(makePdf([hidden, scan + at(40, 640, '未经核对的文字层')]));
  expect(pages.map(page => page.status)).toEqual(['needs_review', 'needs_review']);
  expect(segments).toHaveLength(0);
});

test('a cover is not a printed page, and a stated missing final page raises a warning', async () => {
  const { pages, warnings } = await parseFilingPdf(makePdf([
    at(40, 460, '报告封面'), at(40, 600, '正文') + at(280, 23, '第1页，共2页'),
  ]));
  expect(pages.map(page => page.printedPage)).toEqual([undefined, 1]);
  expect(warnings).toContain('FILING_PAGE_GAP');
});

test('rejects excessive physical page counts', async () => {
  const bytes = makePdf(Array(801).fill(''));
  await expect(parseFilingPdf(bytes)).rejects.toThrow('FILING_PDF_TOO_LARGE');
});

test('preserves explicit thousand-yuan rows and aligned borderless balances across pages', async () => {
  const row = (y: number, label: string, value: string, x = 300) =>
    at(40, y, label) + at(x, y, value) + at(460, y, '9,999');
  const data = await parseFilingPdf(makePdf([
    at(40, 730, '单位：万元') + row(710, '营业收入（千元）', '1,000') +
    at(40, 200, '合并资产负债表') + at(440, 175, '单位：千元') +
    at(40, 150, '项目') + at(290, 150, '期末余额') + at(450, 150, '期初余额') +
    at(40, 130, '流动资产：') + row(110, '货币资金', '2,000'),
    at(40, 700, '流动负债：') + row(680, '合同负债', '3,000') +
    row(660, '应付账款', '4,000', 360) + at(40, 620, '合并利润表') + row(600, '营业收入', '5,000'),
  ]));
  const unit = (value: string) => data.segments.find(s => s.text === value)?.unit;
  expect(unit('1,000')).toBe('千元');
  expect(unit('2,000')).toBe('千元');
  expect(unit('3,000')).toBe('千元');
  expect(unit('4,000')).toBeUndefined();
  expect(unit('5,000')).toBeUndefined();
});
