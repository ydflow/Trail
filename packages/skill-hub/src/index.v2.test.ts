import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { SkillHub, parseSkillMarkdown, skillCapabilityMap } from './index.ts';

let dir = '';

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'skill-hub-v2-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function writeFileAt(relativePath: string, contents: string) {
  const full = join(dir, relativePath);
  await mkdir(join(full, '..'), { recursive: true });
  await writeFile(full, contents, 'utf8');
}

// Creating symlinks on Windows requires Developer Mode or administrator
// privileges. Probe once at module load: when the host cannot create
// symlinks (EPERM), the escape test must SKIP with a reason rather than
// fail — skipping keeps CI green while the security path still runs
// everywhere the primitive exists (including Windows dev-mode hosts).
async function probeSymlinkSupport(): Promise<boolean> {
  const probeDir = await mkdtemp(join(tmpdir(), 'skill-hub-symlink-probe-'));
  try {
    await symlink(join(probeDir, '.'), join(probeDir, 'probe-link'));
    return true;
  } catch {
    return false;
  } finally {
    await rm(probeDir, { recursive: true, force: true });
  }
}

const symlinkSupported = await probeSymlinkSupport();

const SKILL_MD = [
  '---',
  'name: market-data',
  'description: Quotes and K-lines. Triggers: "股价", "kline", "quote"',
  'license: MIT',
  'metadata:',
  '  author: longbridge',
  '  version: "1.0.0"',
  '  risk_level: read_only',
  '  default_install: true',
  '  tier: read',
  '---',
  '# Market Data',
  '',
  'Use the CLI for quotes and klines.',
].join('\n');

describe('parseSkillMarkdown', () => {
  it('reads literal and folded descriptions without consuming later fields or the body', () => {
    for (const mode of ['|', '>']) {
      const doc = [
        '---', 'name: demo', 'description: ' + mode, '  Source: A', '  Second line',
        '', '  Triggers: "股价", "two words"', 'license: MIT', 'metadata:',
        '  requires_login: false', '---', 'text',
      ].join('\r\n');
      const { body, frontmatter } = parseSkillMarkdown('\uFEFF' + doc);
      expect(frontmatter.description).toBe(
        mode === '|' ? 'Source: A\nSecond line\n\nTriggers: "股价", "two words"'
          : 'Source: A Second line\nTriggers: "股价", "two words"'
      );
      expect(frontmatter.license).toBe('MIT');
      expect(frontmatter.metadata).toEqual({ requires_login: false });
      expect(body).toBe('text');
    }
  });

  it('parses frontmatter and body', () => {
    const parsed = parseSkillMarkdown(SKILL_MD);
    expect(parsed.frontmatter.name).toBe('market-data');
    expect(parsed.body).toContain('# Market Data');
  });

  it('treats files without frontmatter as body-only', () => {
    const parsed = parseSkillMarkdown('plain body');
    expect(parsed.frontmatter).toEqual({});
    expect(parsed.body).toBe('plain body');
  });

  it('parses a leading UTF-8 BOM the same as the plain file (LF and CRLF)', () => {
    for (const eol of ['\n', '\r\n']) {
      const text = [
        '---',
        'id: report-demo',
        'name: Report demo',
        'keywords: revenue, cost',
        '---',
        '# Report',
      ].join(eol);
      expect(parseSkillMarkdown(`\uFEFF${text}`)).toEqual(parseSkillMarkdown(text));
    }
  });

  it('keeps the body-only fallback when a BOM file has no frontmatter', () => {
    const parsed = parseSkillMarkdown('\uFEFFplain body');
    expect(parsed.frontmatter).toEqual({});
    expect(parsed.body).toBe('plain body');
  });

  it('preserves a BOM character inside the body', () => {
    const parsed = parseSkillMarkdown('---\nname: demo\n---\nbefore \uFEFF after');
    expect(parsed.body).toBe('before \uFEFF after');
  });
});

describe('SkillHub V2', () => {
  it('indexes the shipped descriptions and resolves Chinese market and earnings queries', async () => {
    const hub = new SkillHub({
      skillsDirectory: join(import.meta.dir, '../../../skills'),
      stateFile: join(dir, 'state.json'),
    });
    await hub.loadSkills();
    const entries = hub.listSkillMetadata();
    expect(entries.map(entry => entry.id).sort()).toEqual(Object.keys(skillCapabilityMap).sort());
    for (const entry of entries) {
      expect(entry.description, entry.id).toMatch(/\p{L}/u);
      expect(entry.description, entry.id).not.toContain('Triggers:');
      if (entry.id !== 'longbridge') expect(entry.keywords.length, entry.id).toBeGreaterThan(0);
      const body = hub.getSkill(entry.id)?.prompt?.system ?? '';
      const paths = new Set((await hub.listSkillResources(entry.id)).map(file => file.path));
      const references = body.match(/references\/[\w./-]+\.md/g) ?? [];
      expect(references.length, entry.id).toBeGreaterThan(0);
      for (const path of references) expect(paths.has(path), entry.id + '/' + path).toBe(true);
    }
    expect(hub.matchSkills('股价？').map(m => m.id)).toContain('longbridge-market-data');
    expect(hub.matchSkills('财报前瞻').map(m => m.id)).toContain('longbridge-earnings');
  });

  it('preserves the last trigger in a long block after a blank line', async () => {
    const words = Array.from({ length: 4096 }, (_, i) => '"term_' + i + '"');
    await writeFileAt('large/SKILL.md', [
      '---', 'name: large', 'description: |', '  Search', '',
      '  Triggers: ' + words.join(',\n  '), '---', 'body',
    ].join('\n'));
    const hub = new SkillHub({ skillsDirectory: dir, stateFile: join(dir, 'state.json') });
    await hub.loadSkills();
    const matches = hub.matchSkills('term_4095');
    expect(matches[0]?.keywords).toHaveLength(words.length);
    expect(matches[0]?.keywords.at(-1)).toBe('term_4095');
  });

  it('lists skill resources including references', async () => {
    await writeFileAt('market-data/SKILL.md', SKILL_MD);
    await writeFileAt('market-data/references/quote.md', '# Quote');
    await writeFileAt('market-data/references/depth.md', '# Depth');
    const hub = new SkillHub({ skillsDirectory: dir, stateFile: join(dir, 'state.json') });
    await hub.loadSkills();

    const resources = await hub.listSkillResources('market-data');
    expect(resources.map((resource) => resource.path)).toEqual([
      'references/depth.md',
      'references/quote.md',
      'SKILL.md',
    ]);
    expect(resources.find((resource) => resource.path === 'SKILL.md')?.kind).toBe('skill');
    expect(resources.find((resource) => resource.path === 'references/depth.md')?.kind).toBe('reference');
  });

  it('reads SKILL.md and reference files', async () => {
    await writeFileAt('market-data/SKILL.md', SKILL_MD);
    await writeFileAt('market-data/references/depth.md', '# Depth doc');
    const hub = new SkillHub({ skillsDirectory: dir, stateFile: join(dir, 'state.json') });
    await hub.loadSkills();

    expect(await hub.readSkillMarkdown('market-data')).toContain('# Market Data');
    expect(await hub.readSkillResource('market-data', 'references/depth.md')).toBe('# Depth doc');
  });

  it('rejects path traversal and absolute paths', async () => {
    await writeFileAt('market-data/SKILL.md', SKILL_MD);
    const hub = new SkillHub({ skillsDirectory: dir, stateFile: join(dir, 'state.json') });
    await hub.loadSkills();

    await expect(hub.readSkillResource('market-data', '../secret.txt')).rejects.toThrow('traversal');
    await expect(hub.readSkillResource('market-data', 'references/../../secret.txt')).rejects.toThrow('traversal');
    await expect(hub.readSkillResource('market-data', '/etc/passwd')).rejects.toThrow('Absolute');
    await expect(hub.readSkillResource('market-data', '')).rejects.toThrow('required');
    await expect(hub.readSkillResource('unknown-skill', 'SKILL.md')).rejects.toThrow('not found');
  });

  it('keeps resources inside their skill when a directory is linked to a sibling', async () => {
    await writeFileAt('market-data/SKILL.md', SKILL_MD);
    await writeFileAt('sibling/example.md', 'sibling resource');
    const link = join(dir, 'market-data', 'references');
    await symlink(join(dir, 'sibling'), link, process.platform === 'win32' ? 'junction' : 'dir');
    const hub = new SkillHub({ skillsDirectory: dir, stateFile: join(dir, 'state.json') });
    await hub.loadSkills();
    await expect(hub.readSkillResource('market-data', 'references/example.md')).rejects.toThrow('escapes');
    const resources = await hub.listSkillResources('market-data');
    expect(resources.map(r => r.path)).not.toContain('references/example.md');
  });

  (symlinkSupported ? it : it.skip)(
    symlinkSupported
      ? 'blocks symlink escapes outside the skill directory'
      : 'blocks symlink escapes outside the skill directory (skipped: host cannot create symlinks — Windows requires Developer Mode or admin)',
    async () => {
      await writeFileAt('market-data/SKILL.md', SKILL_MD);
      await writeFileAt('secret.txt', 'top secret');
      await mkdir(join(dir, 'market-data', 'references'), { recursive: true });
      await symlink(join(dir, 'secret.txt'), join(dir, 'market-data', 'references', 'leak.md'));
      const hub = new SkillHub({ skillsDirectory: dir, stateFile: join(dir, 'state.json') });
      await hub.loadSkills();

      await expect(hub.readSkillResource('market-data', 'references/leak.md')).rejects.toThrow('escapes');
    },
  );

  it('does not expose resources of disabled skills', async () => {
    await writeFileAt('market-data/SKILL.md', SKILL_MD);
    const hub = new SkillHub({ skillsDirectory: dir, stateFile: join(dir, 'state.json') });
    await hub.loadSkills();
    await hub.setEnabled('market-data', false);

    await expect(hub.readSkillResource('market-data', 'SKILL.md')).rejects.toThrow('disabled');
    expect(hub.listSkillMetadata()).toEqual([]);
  });

  it('matches skills by query tokens and scores relevance', async () => {
    await writeFileAt(
      'longbridge-market-data/SKILL.md',
      '---\nname: market data\ndescription: Real-time quotes and K-line charts for stocks.\n---\nbody'
    );
    await writeFileAt(
      'longbridge-technical/SKILL.md',
      '---\nname: technical\ndescription: Technical analysis methodology: moving averages, RSI, MACD.\n---\nbody'
    );
    const hub = new SkillHub({ skillsDirectory: dir, stateFile: join(dir, 'state.json') });
    await hub.loadSkills();

    const matches = hub.matchSkills('NVDA kline chart', 5);
    expect(matches[0]?.id).toBe('longbridge-market-data');

    const technical = hub.matchSkills('RSI moving averages', 5);
    expect(technical[0]?.id).toBe('longbridge-technical');

    expect(hub.matchSkills('zzzz nothing matches', 5)).toEqual([]);
  });

  it('matches keywords when the query carries Chinese or English punctuation', async () => {
    const skill = (name: string, keywords: string) =>
      ['---', `name: ${name}`, `keywords: ${keywords}`, '---', 'Body.'].join('\n');
    await writeFileAt('pulse/SKILL.md', skill('Quote Guide', '现金流, 营收, quote, BRK.B.US'));
    const hub = new SkillHub({ skillsDirectory: dir, stateFile: join(dir, 'state.json') });
    await hub.loadSkills();

    for (const query of ['现金流？', 'Quote?', 'BRK.B.US?', '现金流，营收', 'quote,cash']) {
      expect(hub.matchSkills(query).map((metadata) => metadata.id)).toEqual(['pulse']);
    }
    for (const query of ['？，,?', '.', '? .', '...']) {
      expect(hub.matchSkills(query)).toEqual([]);
    }
  });

  it('keeps the periods inside a security symbol', async () => {
    const skill = (name: string, keywords: string) =>
      ['---', `name: ${name}`, `keywords: ${keywords}`, '---', 'Body.'].join('\n');
    await writeFileAt('full/SKILL.md', skill('full', 'BRK.B.US'));
    await writeFileAt('suffix/SKILL.md', skill('suffix', 'US'));
    const hub = new SkillHub({ skillsDirectory: dir, stateFile: join(dir, 'state.json') });
    await hub.loadSkills();

    expect(hub.matchSkills('BRK.B.US?').map((metadata) => metadata.id)).toEqual(['full']);
  });

  it('extracts trigger keywords from Longbridge-style descriptions', async () => {
    await writeFileAt('lb/SKILL.md', SKILL_MD);
    const hub = new SkillHub({ skillsDirectory: dir, stateFile: join(dir, 'state.json') });
    await hub.loadSkills();

    const metadata = hub.listSkillMetadata()[0];
    expect(metadata.keywords).toContain('股价');
    expect(metadata.keywords).toContain('quote');
    expect(metadata.riskLevel).toBe('read_only');
    expect(metadata.tier).toBe('read');
    expect(metadata.license).toBe('MIT');
    expect(metadata.defaultInstall).toBe(true);
  });

  it('loads a BOM SKILL.md under its declared id, not the directory name', async () => {
    const bomSkill = [
      '---',
      'id: report-demo',
      'name: Report demo',
      'keywords: revenue, cost',
      '---',
      '# Report',
    ].join('\r\n');
    await writeFileAt('some-other-folder/SKILL.md', `\uFEFF${bomSkill}`);
    const hub = new SkillHub({ skillsDirectory: dir, stateFile: join(dir, 'state.json') });
    await hub.loadSkills();

    const metadata = hub.listSkillMetadata()[0];
    expect(metadata.id).toBe('report-demo');
    expect(metadata.keywords).toContain('revenue');
    expect(metadata.keywords).toContain('cost');
    expect(hub.getSkill('report-demo')?.prompt?.system).toBe('# Report');
  });
});
