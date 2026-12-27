import { Type } from '@sinclair/typebox';
import { lstat, readdir, readFile, realpath, stat } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { validateParams } from './validation.ts';

const skillId = Type.String({ minLength: 1, description: 'Enabled skill ID' });
const skillState = Type.Object({ enabled: Type.Record(Type.String(), Type.Boolean()) });

// The desktop can change the persisted settings while this Pi process is running.
async function disabledSkills(file?: string): Promise<Set<string>> {
  if (!file) return new Set();
  try {
    const state = validateParams<{ enabled: Record<string, boolean> }>(
      skillState, JSON.parse(await readFile(file, 'utf8'))
    );
    return new Set(Object.keys(state.enabled).filter(id => !state.enabled[id]));
  } catch (error) {
    // SkillHub creates the file on the first toggle.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Set();
    throw new Error('Cannot verify enabled skills.');
  }
}

async function enabledDirectories(requested?: string): Promise<Map<string, string>> {
  const { FINAGENT_SKILLS_DIR: directory, FINAGENT_SKILLS_STATE_FILE: stateFile } = process.env;
  if (!directory) throw new Error('Skill resources are not available in this runtime.');
  const root = await realpath(directory);
  const disabled = await disabledSkills(stateFile);
  const dirs = new Map<string, string>();
  for (const entry of await readdir(root, { withFileTypes: true })) {
    // Exact membership also rejects case aliases on case-insensitive filesystems.
    if (requested !== undefined && entry.name !== requested) continue;
    if (!entry.isDirectory() || disabled.has(entry.name) || /[\\:\r\n]/.test(entry.name)) continue;
    const path = join(root, entry.name);
    if ((await realpath(path)) !== path) continue;
    // Standalone callers can still access an explicitly named resource directory.
    if (stateFile || requested === undefined) {
      const manifest = await lstat(join(path, 'SKILL.md')).catch(() => undefined);
      if (!manifest?.isFile()) continue;
    }
    dirs.set(entry.name, path);
  }
  return dirs;
}

async function requireSkill(id: string): Promise<string> {
  const directory = (await enabledDirectories(id)).get(id);
  if (!directory) throw new Error('Unknown or disabled skill.');
  return directory;
}

/** Resolve a skill resource path, refusing anything that escapes the root. */
async function resolveSafePath(skillId: string, resourcePath: string): Promise<string> {
  if (typeof resourcePath !== 'string' || resourcePath.length === 0) {
    throw new Error('Resource path is required.');
  }
  const normalized = resourcePath.replaceAll('\\', '/');
  if (normalized.startsWith('/') || normalized.includes(':')) {
    throw new Error(`Absolute paths are not allowed: ${resourcePath}`);
  }
  if (normalized.split('/').includes('..')) {
    throw new Error(`Path traversal is not allowed: ${resourcePath}`);
  }

  const skillRoot = await requireSkill(skillId);
  const candidate = resolve(skillRoot, normalized);
  const realCandidate = await realpath(candidate);
  const prefix = skillRoot.endsWith(sep) ? skillRoot : `${skillRoot}${sep}`;
  if (realCandidate !== skillRoot && !realCandidate.startsWith(prefix)) {
    throw new Error(`Path escapes the skill directory: ${resourcePath}`);
  }
  const fileStat = await stat(realCandidate);
  if (!fileStat.isFile()) {
    throw new Error(`Skill resource is not a file: ${resourcePath}`);
  }
  return realCandidate;
}

async function resourcePaths(skillRoot: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (directory: string) => {
    const dirents = await readdir(directory, { withFileTypes: true });
    for (const dirent of dirents) {
      const full = join(directory, dirent.name);
      if (dirent.isDirectory()) {
        if ((await realpath(full)) === full) await walk(full);
      } else if (dirent.isFile()) {
        out.push(relative(skillRoot, full).replaceAll(sep, '/'));
      }
    }
  };
  await walk(skillRoot);
  return out.sort();
}

export const listSkillResourcesTool = {
  name: 'list_skill_resources',
  label: 'List Skill Resources',
  description:
    'Omit skill to discover enabled IDs and their reference paths. Supply an ID to list all its files.',
  parameters: Type.Object({ skill: Type.Optional(skillId) }),

  async execute(_toolCallId: string, rawParams: { skill?: string }, _signal: AbortSignal) {
    const params = validateParams<{ skill?: string }>(
      listSkillResourcesTool.parameters,
      rawParams
    );
    if (params.skill !== undefined) {
      const paths = await resourcePaths(await requireSkill(params.skill));
      return { content: [{ type: 'text' as const, text: paths.join('\n') }] };
    }
    const dirs = await enabledDirectories();
    const catalog = await Promise.all([...dirs].map(async ([id, dir]) => {
      const paths = await resourcePaths(dir);
      return [id, ...paths.filter(p => p.startsWith('references/') && p.endsWith('.md'))].join('\t');
    }));
    return { content: [{ type: 'text' as const, text: catalog.sort().join('\n') }] };
  },
};

export const readSkillResourceTool = {
  name: 'read_skill_resource',
  label: 'Read Skill Resource',
  description:
    'Read SKILL.md or a relevant reference from an enabled skill. Use list_skill_resources to discover IDs and paths.',
  parameters: Type.Object({
    skill: skillId,
    path: Type.String({
      description: 'File path relative to the skill package.',
    }),
  }),

  async execute(
    _toolCallId: string,
    rawParams: { skill: string; path: string },
    _signal: AbortSignal
  ) {
    const params = validateParams<{ skill: string; path: string }>(
      readSkillResourceTool.parameters,
      rawParams
    );
    const safePath = await resolveSafePath(params.skill, params.path);
    const contents = await readFile(safePath, 'utf8');
    const truncated = contents.length > 40_000
      ? `${contents.slice(0, 40_000)}\n\n[truncated — file is ${contents.length} chars]`
      : contents;
    return {
      content: [{
        type: 'text' as const,
        text: truncated,
      }],
    };
  },
};
