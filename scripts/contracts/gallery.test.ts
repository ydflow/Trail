import { expect, it } from 'bun:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { crc32, inflateSync } from 'node:zlib';

const repo = resolve(import.meta.dir, '../..');
const gallery = join(repo, 'docs/screenshots');
const classic = join(gallery, 'ui-2026-10-16');
const models = join(gallery, 'model-services-2026-12-20');

function pngSize(path: string) {
  const png = readFileSync(path);
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  expect(width).toBeGreaterThan(0);
  expect(height).toBeGreaterThan(0);
  expect(png.subarray(12, 16).toString()).toBe('IHDR');
  const chunks: Buffer[] = [];
  let type = '';
  for (let i = 8; i < png.length;) {
    const end = i + 8 + png.readUInt32BE(i);
    type = png.subarray(i + 4, i + 8).toString();
    expect(crc32(png.subarray(i + 4, end))).toBe(png.readUInt32BE(end));
    if (type === 'IDAT') chunks.push(png.subarray(i + 8, end));
    i = end + 4;
  }
  expect(type).toBe('IEND');
  // The gallery contains non-interlaced 8-bit RGB/RGBA captures.
  expect([2, 6]).toContain(png[25]);
  expect(png[24]).toBe(8);
  expect(png[28]).toBe(0);
  const size = (1 + width * (png[25] === 6 ? 4 : 3)) * height;
  expect(inflateSync(Buffer.concat(chunks), { maxOutputLength: 64 * 1024 * 1024 }).length).toBe(size);
  return [width, height];
}

function localLinks(file: string) {
  const html = Bun.markdown.html(readFileSync(file, 'utf8'));
  const paths = new Set<string>();
  for (const [, uri] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const target = decodeURIComponent(uri.split('#')[0]);
    if (!target || /^(https?:|mailto:)/i.test(target)) continue;
    const path = resolve(dirname(file), target);
    expect(existsSync(path), file + ' → ' + target).toBe(true);
    paths.add(path);
  }
  return paths;
}

it('renders working local links, checks PNG chunks and keeps the two classic galleries complete', () => {
  const index = localLinks(join(gallery, 'README.md'));
  const [zh, en, tr] = ['README.md', 'README.en.md', 'README.tr.md'].map(f => localLinks(join(repo, f)));
  const files = readdirSync(classic).filter(f => f.endsWith('.png'));
  expect(files).toHaveLength(15);
  expect(files.filter(f => f.startsWith('agent-typed-blocks-'))).toHaveLength(3);
  for (const file of files) {
    const path = join(classic, file);
    expect(pngSize(path)).toEqual([1600, file.startsWith('agent-typed-blocks-') ? 1200 : 1000]);
    for (const links of [index, en, tr]) expect(links.has(path), file).toBe(true);
    expect(existsSync(join(gallery, file))).toBe(false);
  }
  for (const file of ['model-services', 'narrow-editor', 'picker', 'advanced', 'manual', 'dark-list', 'unlisted']) {
    const path = join(models, file + '.png');
    const size = pngSize(path);
    expect(index.has(path)).toBe(true);
    if (file === 'narrow-editor') expect(size).toEqual([1184, 740]);
    if (!['manual', 'unlisted'].includes(file)) for (const links of [zh, en, tr]) expect(links.has(path)).toBe(true);
  }
});

it('keeps links to contributing guidance, archived evidence and local test entry points valid', () => {
  for (const pattern of ['*.md', '.github/*.md', 'docs/**/*.md', 'scripts/**/*.md']) {
    for (const rel of new Bun.Glob(pattern).scanSync({ cwd: repo, onlyFiles: true })) {
      localLinks(join(repo, rel));
    }
  }
});
