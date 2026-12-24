import { expect, test } from 'bun:test';
import { headerValues, matchModel, mergeCatalog, modelError } from './modelSettings';

test('multi-word search matches ID, alias and provider in any order', () => {
  expect(matchModel('FLASH 蚂蚁  v4', 'deepseek-v4.1', 'Flash', '蚂蚁百灵')).toBe(true);
  expect(matchModel('DeepSeek Pro', 'deepseek-v4.1-flash')).toBe(false);
  expect(matchModel('  ', 'test')).toBe(true);
});

test('refresh retains manual IDs, aliases and overrides while adding discovery metadata', () => {
  const edited = { id: 'm1', name: 'My model', api: 'anthropic-messages' as const, reasoning: false };
  const manual = { id: 'm2', name: 'Manual' };
  const remote = { id: 'm3', name: 'New' };
  expect(mergeCatalog([edited, manual], [{ id: 'm1', name: 'Remote', reasoning: true, maxTokens: 5000 }, remote, remote]))
    .toEqual([{ ...edited, maxTokens: 5000 }, manual, remote]);
});

test('editing treats unchanged headers differently from clearing them', () => {
  expect(headerValues('  ', false)).toBeUndefined();
  expect(headerValues('', true)).toEqual({});
  expect(headerValues('X-Project: org:one\nX-Group: group', false)).toEqual({ 'x-project': 'org:one', 'x-group': 'group' });
  expect(() => headerValues('x-a: 1\nX-A: 2', false)).toThrow();
  expect(modelError('MODEL_HTTP_401')).toBe('settings.model.auth');
  expect(modelError('MODEL_HTTP_429')).toBe('settings.model.rate');
});
