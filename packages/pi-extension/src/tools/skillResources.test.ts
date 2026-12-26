import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SkillHub } from '@finagent/skill-hub';
import { listSkillResourcesTool, readSkillResourceTool } from './skillResources.ts';

const signal = new AbortController().signal;
const list = async (skill?: string) =>
  (await listSkillResourcesTool.execute('list', skill === undefined ? {} : { skill }, signal)).content[0].text;
const read = async (skill: string, path = 'SKILL.md') =>
  (await readSkillResourceTool.execute('read', { skill, path }, signal)).content[0].text;

describe('Pi skill resources', () => {
  const original = {
    FINAGENT_SKILLS_DIR: process.env.FINAGENT_SKILLS_DIR,
    FINAGENT_SKILLS_STATE_FILE: process.env.FINAGENT_SKILLS_STATE_FILE,
  };
  let temp: string;
  let root: string;
  let stateFile: string;

  beforeEach(async () => {
    temp = await mkdtemp(join(tmpdir(), 'pi-skills-'));
    root = join(temp, 'skills');
    stateFile = join(temp, 'skills-state.json');
    process.env.FINAGENT_SKILLS_DIR = root;
    process.env.FINAGENT_SKILLS_STATE_FILE = stateFile;
    for (const id of ['beta', 'alpha']) {
      await mkdir(join(root, id, 'references'), { recursive: true });
      await writeFile(join(root, id, 'SKILL.md'), id);
      await writeFile(join(root, id, 'references', 'guide.md'), id + ' guide');
    }
    await mkdir(join(root, 'other'));
    await writeFile(join(root, 'other', 'note.md'), 'legacy');
  });

  afterEach(async () => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(temp, { recursive: true, force: true });
  });

  it('uses the same IDs and manifests as the desktop for all bundled skills', async () => {
    const skillsDirectory = join(import.meta.dir, '../../../../skills');
    process.env.FINAGENT_SKILLS_DIR = skillsDirectory;
    const hub = new SkillHub({ skillsDirectory, stateFile });
    await hub.loadSkills();
    const ids = hub.listSkillMetadata().map(skill => skill.id).sort();
    expect(ids.length).toBeGreaterThan(0);
    const catalog = (await list()).split('\n').map(row => row.split('\t'));
    expect(catalog.map(([id]) => id)).toEqual(ids);
    for (const [id, ...paths] of catalog) {
      const refs = (await hub.listSkillResources(id)).filter(r => r.kind === 'reference');
      expect(paths).toEqual(refs.map(r => r.path).sort());
    }
    expect(catalog.find(([id]) => id === 'longbridge-intel')).toContain('references/market-microstructure.md');
    expect(catalog.find(([id]) => id === 'longbridge-research')).toContain('references/consensus.md');
    for (const id of ids) {
      expect(await hub.resolveSkillResourcePath(id, 'SKILL.md'), id)
        .toBe(await realpath(join(skillsDirectory, id, 'SKILL.md')));
    }
  });

  it('discovers IDs and honors persisted desktop toggles without reloading the tools', async () => {
    const hub = new SkillHub({ skillsDirectory: root, stateFile });
    await hub.loadSkills();
    expect(await list()).toBe('alpha\treferences/guide.md\nbeta\treferences/guide.md');
    expect(await list('alpha')).toBe('SKILL.md\nreferences/guide.md');
    expect(await read('alpha', 'references\\guide.md')).toBe('alpha guide');

    await hub.setEnabled('alpha', false);
    expect(await list()).toBe('beta\treferences/guide.md');
    await expect(list('alpha')).rejects.toThrow('disabled');
    await expect(read('alpha', 'references/guide.md')).rejects.toThrow('disabled');
    expect(await read('beta')).toBe('beta');
    await hub.setEnabled('beta', false);
    expect(await list()).toBe('');
    await hub.setEnabled('alpha', true);
    expect(await list()).toBe('alpha\treferences/guide.md');
    expect(await read('alpha')).toBe('alpha');
  });

  it('keeps direct access to standalone directories when no state file is configured', async () => {
    await expect(list('other')).rejects.toThrow();
    delete process.env.FINAGENT_SKILLS_STATE_FILE;
    expect(await list()).toBe('alpha\treferences/guide.md\nbeta\treferences/guide.md');
    expect(await list('other')).toBe('note.md');
    expect(await read('other', 'note.md')).toBe('legacy');
    delete process.env.FINAGENT_SKILLS_DIR;
    await expect(list()).rejects.toThrow('not available');
    await expect(read('alpha')).rejects.toThrow('not available');
  });

  it('rejects invalid state instead of exposing disabled resources', async () => {
    for (const invalid of ['{', '{}', '{"enabled":{"alpha":"false"}}']) {
      await writeFile(stateFile, invalid);
      await expect(list()).rejects.toThrow('Cannot verify');
      await expect(list('alpha')).rejects.toThrow('Cannot verify');
      await expect(read('alpha')).rejects.toThrow('Cannot verify');
    }
  });

  it('rejects skill aliases and paths to siblings, absolute paths and directories', async () => {
    for (const id of ['', '.', '..', 'ALPHA', 'alpha/', 'alpha\\..\\beta', '../skills/beta', root]) {
      await expect(list(id)).rejects.toThrow();
      await expect(read(id)).rejects.toThrow();
    }
    for (const path of ['', 'references', '../beta/SKILL.md', '..\\beta\\SKILL.md',
      '/SKILL.md', 'C:\\SKILL.md', '\\\\host\\share\\x', 'SKILL.md:stream']) {
      await expect(read('alpha', path)).rejects.toThrow();
    }
  });

  it('excludes linked skill roots and linked subdirectories from discovery and reads', async () => {
    const outside = join(temp, 'outside');
    await mkdir(outside);
    await writeFile(join(outside, 'SKILL.md'), 'outside');
    await symlink(outside, join(root, 'alias'), 'junction');
    await symlink(join(root, 'beta'), join(root, 'alpha', 'link'), 'junction');
    await writeFile(stateFile, '{"enabled":{"beta":false}}');
    expect(await list()).toBe('alpha\treferences/guide.md');
    await expect(list('alias')).rejects.toThrow();
    await expect(read('alias')).rejects.toThrow();
    expect(await list('alpha')).toBe('SKILL.md\nreferences/guide.md');
    await expect(read('alpha', 'link/SKILL.md')).rejects.toThrow('escapes');
  });
});
