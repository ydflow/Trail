import { expect, test, afterEach } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Offline simulation of the `stale-claims` job in .github/workflows/issue-claim.yml.
// The clock and the GitHub API are both mocked; no real issue is touched.

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.parse('2026-01-01T00:00:00Z');
const realNow = Date.now;

const workflow = Bun.YAML.parse(
  readFileSync(join(import.meta.dir, '..', '.github', 'workflows', 'issue-claim.yml'), 'utf8')
) as any;
const script: string = workflow.jobs['stale-claims'].steps[0].with.script;
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (...args: string[]) => (...a: unknown[]) => Promise<void>;
const runScript = new AsyncFunction('github', 'context', 'core', script);

type Comment = { id: number; user: { login: string }; body: string; created_at: string };
type State = {
  issues: any[];
  pulls: any[];
  comments: Comment[];
  nextId: number;
  actions: string[];
};

afterEach(() => {
  Date.now = realNow;
});

const at = (day: number) => new Date(T0 + day * DAY).toISOString();

function newState(comments: Comment[] = [], pulls: any[] = []): State {
  return {
    issues: [{
      number: 470,
      labels: [{ name: 'claimed' }],
      assignees: [{ login: 'alice' }],
      pull_request: undefined,
    }],
    pulls,
    comments,
    nextId: 1000,
    actions: [],
  };
}

// Run the scheduled job once at `day` (days after the claim on day 0).
async function sweep(state: State, day: number): Promise<void> {
  const now = T0 + day * DAY;
  Date.now = () => now;
  const github = {
    paginate: async (_fn: unknown, params: any) => {
      if ('labels' in params) return state.issues;
      if ('issue_number' in params) return state.comments;
      return state.pulls.filter(pr => pr.state === params.state);
    },
    rest: {
      pulls: { list: () => undefined },
      issues: {
        listForRepo: () => undefined,
        listComments: () => undefined,
        createComment: async ({ body }: { body: string }) => {
          state.comments.push({
            id: state.nextId++,
            user: { login: 'github-actions[bot]' },
            body,
            created_at: at(day),
          });
          state.actions.push(`comment:${day}`);
        },
        removeAssignees: async ({ assignees }: { assignees: string[] }) => {
          state.issues[0].assignees = state.issues[0].assignees.filter(
            (a: { login: string }) => !assignees.includes(a.login)
          );
          state.actions.push(`release:${day}`);
        },
        get: async () => ({ data: { assignees: state.issues[0].assignees } }),
        removeLabel: async () => {
          state.issues[0].labels = [];
        },
      },
    },
  };
  await runScript(github, { repo: { owner: 'o', repo: 'r' } }, { setFailed() {} });
}

const claim: Comment = { id: 1, user: { login: 'alice' }, body: '/claim', created_at: at(0) };
const reminderCount = (s: State) =>
  s.comments.filter(c => c.user.login === 'github-actions[bot]' && c.body.includes('stale-claim-reminder:alice')).length;
const reply = (id: number, day: number, body: string): Comment => ({
  id, user: { login: 'alice' }, body, created_at: at(day),
});

test('no reply: reminder on day 7, release on day 10', async () => {
  const s = newState([claim]);
  await sweep(s, 7);
  expect(reminderCount(s)).toBe(1);
  await sweep(s, 10);
  expect(s.actions).toEqual(['comment:7', 'release:10', 'comment:10']);
});

test('short reply on day 8 restarts the 7-day clock: reminder again on day 15, not before', async () => {
  const s = newState([claim]);
  await sweep(s, 7);
  expect(reminderCount(s)).toBe(1);
  s.comments.push(reply(2, 8, '在补测试'));
  await sweep(s, 10);
  expect(s.actions).toEqual(['comment:7']);
  expect(s.issues[0].assignees.length).toBe(1);
  await sweep(s, 15);
  expect(reminderCount(s)).toBe(2);
  // Repeated checks after the new reminder must not remind again or release early.
  await sweep(s, 16);
  await sweep(s, 17);
  expect(reminderCount(s)).toBe(2);
  expect(s.issues[0].assignees.length).toBe(1);
  // No reply after the day-15 reminder: released on day 18.
  await sweep(s, 18);
  expect(s.actions).toEqual(['comment:7', 'comment:15', 'release:18', 'comment:18']);
});

test('long reply on day 8 also restarts the clock: reminder on day 15', async () => {
  const s = newState([claim, reply(2, 8, '已复现这个问题，正在补充回归测试')]);
  await sweep(s, 10);
  expect(reminderCount(s)).toBe(0);
  await sweep(s, 15);
  expect(reminderCount(s)).toBe(1);
});

test('linked open PR keeps the claim alive on day 7 and day 10', async () => {
  const pr = { state: 'open', user: { login: 'alice' }, title: 'Fix login', body: 'Closes #470' };
  const s = newState([claim], [pr]);
  await sweep(s, 7);
  await sweep(s, 10);
  expect(s.actions).toEqual([]);
  expect(s.issues[0].assignees.length).toBe(1);
});

for (const [description, pr, protectedClaim] of [
  ['short reference in title', { title: 'Fix #470' }, true],
  ['short reference in body', { body: 'Closes #470' }, true],
  ['issue URL in title', { title: 'Fix https://github.com/o/r/issues/470' }, true],
  ['Markdown issue URL in body', { body: '[Issue](https://github.com/O/R/issues/470)' }, true],
  ['other repository', { body: 'Fixes https://github.com/o/other/issues/470' }, false],
  ['longer issue number', { body: 'Fixes https://github.com/o/r/issues/4700' }, false],
  ['longer short reference', { title: 'Fix #4700' }, false],
  ['different author', { author: 'bob', body: 'Fixes https://github.com/o/r/issues/470' }, false],
  ['closed PR', { state: 'closed', body: 'Fixes https://github.com/o/r/issues/470' }, false],
] as const) {
  test(`release deadline: ${description}`, async () => {
    const s = newState([claim]);
    await sweep(s, 7);
    s.pulls.push({
      state: 'open',
      user: { login: 'author' in pr ? pr.author : 'alice' },
      ...pr,
    });
    await sweep(s, 10);
    expect(s.actions).toEqual(protectedClaim ? ['comment:7'] : ['comment:7', 'release:10', 'comment:10']);
    expect(s.issues[0].assignees).toEqual(protectedClaim ? [{ login: 'alice' }] : []);
    expect(s.issues[0].labels).toEqual(protectedClaim ? [{ name: 'claimed' }] : []);
  });
}

const claimScript: string = workflow.jobs.claim.steps[0].with.script;
const runClaimScript = new AsyncFunction('github', 'context', 'core', claimScript);

async function commentOnIssue(body: string, assignees: string[] = [], state = 'open') {
  let current = assignees.map(login => ({ login }));
  const writes: string[] = [];
  const failures: string[] = [];
  const github = {
    rest: {
      issues: {
        get: async () => ({ data: { assignees: current } }),
        getLabel: async () => ({}),
        createLabel: async () => { writes.push('createLabel'); },
        addAssignees: async (params: { assignees: string[] }) => {
          current = [...current, ...params.assignees.map(login => ({ login }))];
          writes.push(`assign:${params.assignees}`);
        },
        removeAssignees: async (params: { assignees: string[] }) => {
          current = current.filter(a => !params.assignees.includes(a.login));
          writes.push(`unassign:${params.assignees}`);
        },
        addLabels: async ({ labels }: { labels: string[] }) => { writes.push(`label:${labels}`); },
        removeLabel: async ({ name }: { name: string }) => { writes.push(`unlabel:${name}`); },
        createComment: async () => { writes.push('comment'); },
      },
    },
  };
  const payload = { issue: { number: 470, state }, comment: { user: { login: 'alice' }, body } };
  await runClaimScript(
    github,
    { repo: { owner: 'o', repo: 'r' }, payload },
    { setFailed: (message: string) => failures.push(message) }
  );
  expect(failures).toEqual([]);
  return writes;
}

const claimed = ['assign:alice', 'label:claimed', 'comment'];

test.each([
  ['/claim', claimed],
  ['我想认领', claimed],
  ['我来处理', claimed],
  ['我来处理。', claimed],
  ['我来处理\n\n先补回归测试，再改匹配逻辑。', claimed],
  ['我来处理\r\n这个范围合适吗？', claimed],
  ['我来处理这个吗', []],
  ['我来处理？', []],
  ['我来处理这类问题时会先看日志', []],
  ['> 我来处理\n\n请问还在跟进吗？', []],
  ['可以考虑拆成两步\n我来处理', []],
  ['/release', ['comment']],
])('claim job and stale check agree on %j', async (body, writes) => {
  expect(await commentOnIssue(body)).toEqual(writes);

  const s = newState([reply(1, 0, body)]);
  await sweep(s, 7);
  expect(reminderCount(s)).toBe(writes.includes('assign:alice') ? 1 : 0);
});

test('「我来处理」 keeps the existing claim guards', async () => {
  expect(await commentOnIssue('我来处理', ['bob'])).toEqual(['comment']);
  expect(await commentOnIssue('我来处理', ['alice'])).toEqual(['label:claimed', 'comment']);
  expect(await commentOnIssue('我来处理', [], 'closed')).toEqual([]);
});

test('an issue claimed with 「我来处理」 can be released by its assignee or the stale check', async () => {
  expect(await commentOnIssue('/release', ['alice'])).toEqual(['unassign:alice', 'unlabel:claimed', 'comment']);

  const s = newState([reply(1, 0, '我来处理')]);
  await sweep(s, 7);
  await sweep(s, 10);
  expect(s.actions).toEqual(['comment:7', 'release:10', 'comment:10']);
});
