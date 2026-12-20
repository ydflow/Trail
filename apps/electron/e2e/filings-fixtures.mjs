// Small deterministic edge cases only. Annual/quarterly disclosures come from
// the external directory supplied to filings.mjs, never from this generator.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

function stream(data, attributes = '') {
  return '<< ' + attributes + ' /Length ' + data.length + ' >>\nstream\n' + data + '\nendstream';
}

export function pdf(pages, jpeg) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count ' + pages.length + ' /Kids [' + pages.map((_, i) => (5 + 2 * i) + ' 0 R').join(' ') + '] >>',
    jpeg ? stream(jpeg.toString('latin1'), '/Type /XObject /Subtype /Image /Width 1200 /Height 1600 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode')
      : '<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [4 0 R] >>',
    jpeg ? 'null' : '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 4 >> '
      + '/FontDescriptor << /Type /FontDescriptor /FontName /STSong-Light /Flags 4 /FontBBox [0 -200 1000 900] '
      + '/Ascent 840 /Descent -160 /StemV 80 /ItalicAngle 0 /CapHeight 700 >> >>',
  ];
  const resources = jpeg ? '/XObject << /Scan 3 0 R >>' : '/Font << /F1 3 0 R >>';
  for (const page of pages) {
    objects.push('<< /Type /Page /Parent 2 0 R /Resources << ' + resources
      + ' >> /MediaBox [0 0 600 800] /Contents ' + (objects.length + 2) + ' 0 R >>', stream(page));
  }
  let data = '%PDF-1.7\n';
  const offsets = objects.map((obj, i) => {
    const offset = data.length;
    data += (i + 1) + ' 0 obj\n' + obj + '\nendobj\n';
    return String(offset).padStart(10, '0') + ' 00000 n \n';
  });
  const xref = data.length;
  data += 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n' + offsets.join('')
    + 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
  return Buffer.from(data, 'latin1');
}

export function at(x, y, text, size = 14) {
  return 'BT /F1 ' + size + ' Tf ' + x + ' ' + y + ' Td <'
    + Buffer.from(text, 'utf16le').swap16().toString('hex') + '> Tj ET\n';
}

function sample(amount, gap = false) {
  const label = at(50, 745, '离线验收数据，非真实财报', 12);
  const numbered = (n, body) => label + body + at(280, 24, n + ' / 3', 12);
  return pdf([
    label + at(90, 465, '半年度报告修订验收样例', 26) + at(90, 415, '2026 年 6 月 30 日'),
    numbered(1, at(50, 665, '合同负债主要为经销商预收款。') + at(50, 595, '单位：万元')
      + at(50, 560, '项目') + at(260, 560, '期末余额') + at(420, 560, '期初余额')
      + at(50, 530, '合同负债') + at(260, 530, amount) + at(420, 530, '12000')),
    ...(gap ? [] : [numbered(2, at(50, 665, '本页用于检验页码连续性。'))]),
    numbered(3, at(50, 665, '本附件仅供验收，数据均为虚构。')),
  ]);
}

export function writeFixtures(folder) {
  const put = (name, bytes) => {
    const path = join(folder, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
    return path;
  };
  return {
    // Many real text objects keep parsing active long enough to observe progress
    // and exercise cancellation without slowing down the parser under test.
    queue: put('队列进度验收.pdf', pdf(Array.from({ length: 440 }, (_, i) =>
      at(50, 770, '队列验收数据，非真实财报') + at(280, 22, (i + 1) + ' / 440')
      + Array.from({ length: 36 }, (_, row) => {
        const y = 735 - row * 19;
        return at(50, y, '验收行') + at(260, y, String(row + 1)) + at(420, y, String(i + 1));
      }).join('')))),
    original: put('修订验收.pdf', sample('12345')),
    revision: put('更正/修订验收.pdf', sample('13888')),
    gap: put('缺页验收.pdf', sample('12345', true)),
    broken: put('损坏验收.pdf', '%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2'),
  };
}

// A raster image with no text layer. The correction must be provided by the user.
export async function writeScan(folder, page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1600;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 1200, 1600);
    ctx.fillStyle = '#222';
    ctx.font = '32px "Microsoft YaHei", sans-serif';
    ctx.fillText('扫描页验收样例，数据均为虚构', 120, 140);
    ctx.font = '40px "Microsoft YaHei", sans-serif';
    ctx.fillText('合同负债 12345 万元', 120, 380);
    ctx.fillText('1', 588, 1520);
    return canvas.toDataURL('image/jpeg', .96).split(',')[1];
  });
  const path = join(folder, '扫描验收.pdf');
  writeFileSync(path, pdf(['q 600 0 0 800 0 0 cm /Scan Do Q'], Buffer.from(data, 'base64')));
  return path;
}
