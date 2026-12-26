import cases from './skill-cases.json';
import { reviewSkillExplanation } from './skill-explanation.ts';

type Field = boolean | number | string;

export interface SkillCase {
  id: string;
  task: string;
  expected: Readonly<Record<string, Field>>;
}

function validFields(fields: object): fields is Record<string, Field> {
  const values = Object.values(fields);
  return values.length === 8 && values.every(value =>
    typeof value === 'boolean' || typeof value === 'string' || Number.isFinite(value)
  );
}

export const skillCases: readonly SkillCase[] = cases.map(({ id, task, expected }) => {
  if (!validFields(expected)) throw new Error(`Invalid answer key for ${id}`);
  return { id, task, expected };
});

interface ProbeError {
  reason: 'missing' | 'type' | 'value';
  expected: Field;
  actual?: unknown;
}

// Python strip().casefold() for ASCII answer keys, including long s and ligatures.
function fold(value: string) {
  return value
    .replace(/^[\p{White_Space}\u001c-\u001f]+|[\p{White_Space}\u001c-\u001f]+$/gu, '')
    .toLowerCase()
    .replace(/[ßſ\ufb00-\ufb06]/gu, char => char.toUpperCase().toLowerCase());
}

function matches(actual: unknown, expected: Field): boolean {
  if (typeof expected === 'string') return typeof actual === 'string' && fold(actual) === fold(expected);
  if (typeof expected === 'number') return typeof actual === 'number' && Math.abs(actual - expected) <= 0.0100000001;
  return actual === expected;
}

/** Only the eight structured fields are scored. Free text and extra keys are ignored. */
export function scoreSkillCase(id: string, answer: unknown) {
  const item = skillCases.find(item => item.id === id);
  if (!item) throw new Error(`Unknown skill case: ${id}`);
  if (typeof answer !== 'object' || answer === null || Array.isArray(answer)) {
    throw new TypeError('Expected a JSON object containing answer fields');
  }

  const probes: Record<string, boolean> = {};
  const errors: Record<string, ProbeError> = {};
  for (const [key, expected] of Object.entries(item.expected)) {
    const actual = (answer as Record<string, unknown>)[key];
    if (!Object.hasOwn(answer, key)) {
      errors[key] = { reason: 'missing', expected };
    } else if (!matches(actual, expected)) {
      errors[key] = { reason: typeof actual === typeof expected ? 'value' : 'type', expected, actual };
    }
    probes[key] = !Object.hasOwn(errors, key);
  }
  const total = Object.keys(probes).length;
  return { id, score: total - Object.keys(errors).length, total, probes, errors };
}

if (import.meta.main) {
  try {
    const [id, file, ...extra] = process.argv.slice(2);
    if (!id || !file || extra.length) throw new Error('Usage: bun scripts/eval/skill-cases.ts <id> <answer.json>');
    const answer = await Bun.file(file).json();
    const result = scoreSkillCase(id, answer);
    const reviewFlags = reviewSkillExplanation(id, answer.explanation);
    console.log(JSON.stringify({ ...result, reviewFlags }, null, 2));
    if (result.score !== result.total) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  }
}
