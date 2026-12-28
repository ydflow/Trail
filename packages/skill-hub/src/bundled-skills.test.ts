import { readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { SkillHub } from './index.ts';

const skillsDirectory = join(import.meta.dir, '../../../skills');
const queries: Record<string, string[]> = {
  longbridge: ['account'],
  'longbridge-content': ['公告', 'filing'],
  'longbridge-derivatives': ['行权价', 'Greeks'],
  'longbridge-earnings': ['财报前瞻', 'earnings preview'],
  'longbridge-fundamentals': ['资产负债', 'balance sheet'],
  'longbridge-intel': ['策略筛选', 'screener'],
  'longbridge-market-data': ['盘口', 'orderbook'],
  'longbridge-portfolio': ['持仓', 'positions'],
  'longbridge-quant': ['配对交易', 'cointegration'],
  'longbridge-research': ['机构评级', 'analyst rating'],
  'longbridge-technical': ['一目均衡表', 'Ichimoku'],
  'longbridge-value-investing': ['护城河', 'moat'],
  'longbridge-watchlist': ['自选股', 'price alert'],
};
const ids = Object.keys(queries).sort();

async function loadHub(stateFile: string) {
  const hub = new SkillHub({ skillsDirectory, stateFile });
  await hub.loadSkills();
  return hub;
}

async function checkResource(hub: SkillHub, id: string, path: string) {
  const expected = await readFile(join(skillsDirectory, id, path), 'utf8');
  expect(await hub.readSkillResource(id, path), `${id}/${path}`).toBe(expected);
}

describe('bundled skills', () => {
  for (const [id, terms] of Object.entries(queries)) {
    it(`reads all ${id} resources and persists its toggle independently`, async () => {
      const stateFile = join(tmpdir(), `trail-skills-${crypto.randomUUID()}.json`);
      try {
        const hub = await loadHub(stateFile);
        const cwd = join(skillsDirectory, id);
        const files = new Bun.Glob('**/*').scanSync({ cwd, onlyFiles: true, dot: true });
        const paths = Array.from(files, path => path.replaceAll('\\', '/')).sort();
        const resources = await hub.listSkillResources(id);
        expect(resources.map(file => file.path).sort()).toEqual(paths);
        const manifest = await hub.readSkillMarkdown(id);
        const routes = new Set(manifest.match(/references\/[\w./-]+\.md/g));
        for (const route of routes) expect(paths, id).toContain(route);
        for (const path of paths.filter(path => /^references\/[^/]+\.md$/.test(path))) {
          expect(routes.has(path), `${id} must expose ${path}`).toBe(true);
        }
        for (const path of paths) await checkResource(hub, id, path);

        await hub.setEnabled(id, false);
        await expect(hub.readSkillMarkdown(id)).rejects.toThrow('disabled');
        const disabled = await loadHub(stateFile);
        // Settings still lists the package, while discovery and resource reads exclude it.
        expect(disabled.listSkills().map(skill => skill.id).sort()).toEqual(ids);
        expect(disabled.getSkill(id)?.metadata.enabled).toBe(false);
        const others = ids.filter(other => other !== id);
        expect(disabled.listSkillMetadata().map(skill => skill.id).sort()).toEqual(others);
        for (const other of others) await checkResource(disabled, other, 'SKILL.md');
        for (const term of terms) {
          expect(disabled.matchSkills(term).map(skill => skill.id), term).not.toContain(id);
        }
        await expect(disabled.listSkillResources(id)).rejects.toThrow('disabled');
        for (const path of paths) {
          await expect(disabled.readSkillResource(id, path)).rejects.toThrow('disabled');
        }

        await disabled.setEnabled(id, true);
        const enabled = await loadHub(stateFile);
        expect(enabled.listSkillMetadata().map(skill => skill.id).sort()).toEqual(ids);
        await checkResource(enabled, id, 'SKILL.md');
        for (const term of terms) {
          expect(enabled.matchSkills(term).map(skill => skill.id), term).toContain(id);
        }
      } finally {
        await rm(stateFile, { force: true });
      }
    });
  }
});
