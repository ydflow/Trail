import { expect, test } from 'bun:test';
import { decisionPresets, type DecisionConfig } from '@finagent/core';
import { checkedConfig, cloudDecision, readDecisionScores } from './decisionApi.ts';

const rows = ['营收同比上升', '董事会成员'];
const results = [{ index: 1, relevance_score: 0.1 }, { index: 0, relevance_score: 0.9 }];

for (const preset of decisionPresets) {
  test('checks request and restores input order for ' + preset.id, async () => {
    const config: DecisionConfig = { provider: preset.id, model: preset.models[0] ?? 'example',
      endpoint: preset.endpoint || (preset.id === 'aliyun'
        ? 'https://demo.cn-beijing.maas.aliyuncs.com/api/v1/services/rerank/text-rerank/text-rerank'
        : 'https://example.com/v1/systemone'), protocol: preset.protocol };
    const score = cloudDecision(config, 'test-only-key', async (url, init) => {
      expect(url).toBe(config.endpoint);
      expect(init.redirect).toBe('error');
      expect(init.credentials).toBe('omit');
      expect(init.headers).toMatchObject({ Authorization: 'Bearer test-only-key' });
      const body = JSON.parse(String(init.body));
      expect(body.model).toBe(config.model);
      expect(init.body).not.toContain('test-only-key');
      switch (preset.protocol) {
        case 'systemone':
          expect(body.state).toEqual({ query: '营收', evidence: ['上轮证据'] });
          expect(body.questions.candidate_1.instructions.candidate_passage).toBe(rows[0]);
          expect(body.questions.candidate_2.type).toBe('noul');
          return Response.json({ answers: { candidate_2: { type: 'noul', noul: 0.1 }, candidate_1: { type: 'noul', noul: 0.9 } } });
        case 'decisions':
          expect(JSON.parse(body.input).evidence).toEqual(['上轮证据']);
          expect(body.questions[0].instructions).toContain(rows[0]);
          return Response.json({ answers: results.map(r => ({ type: 'predicate', name: 'candidate_' + (r.index + 1),
            probability: r.relevance_score })) });
        case 'voyage':
          expect(body.top_k).toBe(2);
          expect(body.documents).toEqual(rows);
          return Response.json({ data: results });
        case 'dashscope':
          expect(body.input.documents).toEqual(rows);
          return Response.json({ output: { results } });
        default:
          expect(body.documents).toEqual(rows);
          expect(body.top_n).toBe(2);
          return Response.json({ results });
      }
    });
    expect(await score('营收', rows, undefined, { lane: 'initial', query: '营收', evidence: ['上轮证据'] })).toEqual([.9, .1]);
  });
}

test('rejects malformed scores, incomplete coverage, duplicate and foreign ids', () => {
  for (const results of [[], [{ index: 1, relevance_score: 1 }], [0, 0], [0, 2], [-1, 1],
    [{ index: 0, relevance_score: 0 }, { index: 0, relevance_score: 0 }],
    [{ index: 0, relevance_score: 1 }, { index: 1, relevance_score: -0.1 }]]) {
    expect(() => readDecisionScores('rerank', { results }, 2)).toThrow();
  }
  for (const item of [{ noul: .2 }, { type: 'noul', noul: Infinity }, { type: 'noul', noul: '1' }]) {
    expect(() => readDecisionScores('systemone', { answers: { candidate_1: item } }, 1)).toThrow();
  }
  expect(() => readDecisionScores('systemone', { answers: { candidate_2: { type: 'noul', noul: .5 } } }, 1)).toThrow();
});

test('validates destination, never retries or forwards untrusted responses', async () => {
  const config: DecisionConfig = { provider: 'custom', protocol: 'decisions', model: 'test', endpoint: 'https://example.com/v1/decisions' };
  expect(() => checkedConfig({ ...config, provider: 'openai' })).toThrow();
  for (const endpoint of ['http://example.com/v1', 'https://a@b.com/c', 'https://a.com/api?key=b',
    'https://a.com/api#fragment', 'https://127.0.0.1/test', 'https://host.local/api']) {
    expect(() => checkedConfig({ ...config, endpoint })).toThrow();
  }
  let n = 0;
  const score = cloudDecision(config, 'key', async () => { n++; return new Response('private', { status: 401 }); });
  await expect(score('test', rows)).rejects.toThrow('Invalid decision service');
  await expect(score('test', rows, AbortSignal.abort())).rejects.toThrow();
  expect(n).toBe(1);
});
