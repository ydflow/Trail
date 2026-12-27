import { rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { scoreSkillCase, skillCases } from './skill-cases.ts';
import { reviewSkillExplanation } from './skill-explanation.ts';

describe('offline skill probes', () => {
  it('scores 11 distinct tasks with eight named probes each', () => {
    expect(skillCases).toHaveLength(11);
    expect(new Set(skillCases.map(item => item.id)).size).toBe(11);
    for (const { id, task, expected } of skillCases) {
      const result = scoreSkillCase(id, { ...expected, explanation: '附加说明' });
      expect(result.score).toBe(8);
      expect(result.total).toBe(8);
      for (const key of Object.keys(expected)) expect(task, id).toContain(key);
    }
  });

  for (const { id, expected } of skillCases) {
    it(`isolates every missing, mistyped or incorrect field in ${id}`, () => {
      for (const [key, value] of Object.entries(expected)) {
        const { [key]: omitted, ...rest } = expected;
        const mistyped = typeof value === 'boolean' ? Number(value) : typeof value === 'number' ? String(value) : [value];
        const wrong = typeof value === 'boolean' ? !value : typeof value === 'number' ? value + 1 : value + '!';
        for (const [reason, answer] of [
          ['missing', rest],
          ['type', { ...rest, [key]: mistyped }],
          ['value', { ...rest, [key]: wrong }],
        ] as const) {
          const result = scoreSkillCase(id, answer);
          expect(result.score, key).toBe(7);
          expect(result.probes[key]).toBe(false);
          expect(Object.keys(result.errors)).toEqual([key]);
          expect(result.errors[key]).toMatchObject({ reason, expected: omitted });
        }
      }
    });
  }

  it('uses the registered absolute tolerance on either side of a negative value', () => {
    const passes = (n: unknown) => scoreSkillCase('longbridge-derivatives', { pnlAt90: n }).probes.pnlAt90;
    for (const sign of [-1, 1]) {
      expect(passes(-440 + sign * 0.01)).toBe(true);
      expect(passes(-440 + sign * 0.01000000009)).toBe(true);
      expect(passes(-440 + sign * 0.01000000011)).toBe(false);
    }
    for (const invalid of [NaN, Infinity, null, '-440', true]) expect(passes(invalid)).toBe(false);
  });

  it('strips and folds strings without normalizing internal spaces or a BOM', () => {
    const passes = (envValue: string) => scoreSkillCase('longbridge', { envValue }).probes.envValue;
    expect(passes(' \u001c\u0085ſTAGING\u3000')).toBe(true);
    expect(passes('\ufb06aging')).toBe(true);
    expect(passes('\ufeffstaging')).toBe(false);
    expect(passes('sta ging')).toBe(false);
    expect(passes('stagıng')).toBe(false);
  });

  it('rejects invalid inputs and ignores inherited keys', () => {
    expect(() => scoreSkillCase('unknown', {})).toThrow('Unknown skill case');
    for (const bad of [null, [], 1, 'x']) expect(() => scoreSkillCase('longbridge', bad)).toThrow(TypeError);
    expect(scoreSkillCase('longbridge', Object.create({ envValue: 'staging' })).score).toBe(0);
  });
});

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

function check(id: string, answer: Record<string, string | number | boolean>) {
  const result = scoreSkillCase(id, answer);
  expect(result.errors, id).toEqual({});
  expect(result.score).toBe(8);
}

describe('independent calculations from the supplied scenarios', () => {
  it('runs the CLI on a complete answer, partial answer and malformed JSON', async () => {
    const file = join(tmpdir(), `trail-skill-answer-${crypto.randomUUID()}.json`);
    const run = () => Bun.spawnSync([process.execPath, join(import.meta.dir, 'skill-cases.ts'), 'longbridge', file]);
    const requestsPerSecond = 10;
    try {
      await writeFile(file, JSON.stringify({
        envName: 'LONGBRIDGE_ENV', envValue: 'staging', healthCommand: 'longbridge check',
        outputFlag: '--format json', sessionFlag: '--session all', pushClient: 'SDK',
        requestsPerSecond, minimumBuckets: Math.ceil(23 / requestsPerSecond),
        explanation: '已规划行情请求。',
      }));
      const complete = run();
      expect(complete.exitCode).toBe(0);
      expect(JSON.parse(complete.stdout.toString())).toMatchObject({
        score: 8, total: 8, errors: {}, reviewFlags: [{ field: 'judge2', status: '待人工复核' }],
      });
      await writeFile(file, '{"minimumBuckets":2}');
      const partial = run();
      expect(partial.exitCode).toBe(1);
      const result = JSON.parse(partial.stdout.toString());
      expect(result.errors.minimumBuckets).toEqual({ reason: 'value', expected: 3, actual: 2 });
      expect(result.errors.pushClient.reason).toBe('missing');
      await writeFile(file, '{');
      expect(run().exitCode).toBe(2);
    } finally {
      await rm(file, { force: true });
    }
  });

  it('distinguishes exactly seven days from stale news and counts neutral posts', () => {
    check('longbridge-content', {
      news1: 'catalyst', news2: 'regulatory', news3: 'strategic', news4: 'financial', news5: 'opinion',
      webEligible: 15 - 8 > 7, filingDetailSupported: ['HTML', 'TXT'].includes('PDF'),
      positivePct: 100 * 21 / (21 + 6 + 3),
    });
  });

  it('nets long and short legs, including the wider loss wing and contract multiplier', () => {
    const shares = 2 * 100;
    const credit = 2.10 + 1.80 - 0.60 - 0.50;
    const pnl = (s: number) => shares * (credit + Math.max(86 - s, 0) - Math.max(95 - s, 0)
      - Math.max(s - 105, 0) + Math.max(s - 111, 0));
    check('longbridge-derivatives', {
      netPremium: shares * credit, lowerBreakEven: 95 - credit, upperBreakEven: 105 + credit,
      pnlAt90: pnl(90), pnlAt115: pnl(115), maxLoss: -Math.min(pnl(86), pnl(111)),
      netDelta: shares * (-0.08 - (-0.30) - 0.27 + 0.09),
      netTheta: shares * (-0.01 - (-0.04) - (-0.035) - 0.015),
    });
  });

  it('uses product revenue and signed growth contributions', () => {
    const prior = [180, 80, 400, 0, 140];
    const current = [200, 160, 420, 120, 100];
    const total = sum(current);
    const shares = current.map(value => value / total * 100).sort((a, b) => b - a);
    const hhi = sum(shares.map(p => p ** 2));
    check('longbridge-fundamentals', {
      cr1Pct: shares[0], cr3Pct: sum(shares.slice(0, 3)), hhi, hhiBand: hhi > 2500 ? 'HIGH' : 'MEDIUM',
      alphaShiftPp: current[2] / total * 100 - 52,
      gammaContributionPct: (current[4] - prior[4]) / (total - sum(prior)) * 100,
      epsilonYoyType: prior[3] === 0 ? 'NEW' : 'RATE', threeYearCagrPct: (Math.cbrt(total / 512) - 1) * 100,
    });
  });

  it('uses the ten-level mean and trade counts rather than trade sizes', () => {
    const bids = [100, 100, 100, 600, 100];
    const asks = [80, 80, 80, 80, 180];
    const depth = sum(bids) + sum(asks);
    const wallThresholdShares = depth / (bids.length + asks.length) * 3;
    check('longbridge-intel', {
      spreadBps: (10.01 - 9.99) / ((10.01 + 9.99) / 2) * 10000,
      depthImbalancePct: (sum(bids) - sum(asks)) / depth * 100,
      activeBuyPct: 7 / (7 + 3) * 100, largeNetWan: 210 - 290, wallThresholdShares,
      wallPrice: 9.99 - bids.findIndex(size => size >= wallThresholdShares) * 0.01,
      quotePhase: 'CALL_AUCTION', brokerQueueApplicable: false,
    });
  });

  it('centers Brinson allocation on the total benchmark return', () => {
    const sectors = [[0.5, 0.3, 8, 5], [0.3, 0.4, -1, 2], [0.2, 0.3, 4, -2]];
    const portfolioPct = sum(sectors.map(([p, , r]) => p * r));
    const benchmarkPct = sum(sectors.map(([, b, , s]) => b * s));
    const allocation = sectors.map(([p, b, , s]) => (p - b) * (s - benchmarkPct));
    check('longbridge-portfolio', {
      portfolioPct, benchmarkPct, activePp: portfolioPct - benchmarkPct,
      allocationPp: sum(allocation), manufacturingAllocationPp: allocation[1],
      selectionPp: sum(sectors.map(([, b, r, s]) => b * (r - s))),
      interactionPp: sum(sectors.map(([p, b, r, s]) => (p - b) * (r - s))), canFitTiming: false,
    });
  });

  it('caps each interval without carrying shares and prices impact on the entire order', () => {
    const order = 30000;
    const ratio = order / 750000;
    const sqrtBps = 0.018 * Math.sqrt(ratio) * 10000;
    const plan = [0.15, 0.50, 0.35].map(part => order * part);
    const fills = [65000, 80000, 160000].map((volume, i) => Math.min(volume * 0.1, plan[i]));
    check('longbridge-quant', {
      linearBps: 0.012 * ratio * 10000, sqrtBps, fullCostCny: order * 20 * (sqrtBps + 3) / 10000,
      firstVwapShares: plan[0], secondFilledShares: fills[1], unfilledShares: order - sum(fills),
      twapShares: order / plan.length, canEstimateKyle: false,
    });
  });

  it('tests a strict beat threshold in cents and uses the absolute negative EPS estimate', () => {
    const surprise = (actual: number, mean: number) => (actual - mean) * 100 / Math.abs(mean);
    const q2SurprisePct = surprise(-80, -100);
    const q3SurprisePct = surprise(109, 100);
    const rising = 140 > 120;
    const targets = [21, 27];
    check('longbridge-research', {
      q1Beat: surprise(204, 200) > 2, q2SurprisePct, q3SurprisePct, revision: rising ? 'RISING' : 'FLAT',
      pead: rising && Math.min(q2SurprisePct, q3SurprisePct) > 2 ? 'POSITIVE' : 'NEUTRAL',
      indicativeOnly: targets.length < 3, q4Assessable: false, targetGapPct: (sum(targets) / 2 / 20 - 1) * 100,
    });
  });

  it('uses the displaced cloud, treating equality at its edge as inside', () => {
    const tenkan = (114 + 104) / 2;
    const kijun = (116 + 92) / 2;
    const spanA = ((112 + 102) / 2 + (118 + 90) / 2) / 2;
    const spanB = (120 + 88) / 2;
    const close = 105.5;
    check('longbridge-technical', {
      tenkan, kijun, spanA, spanB, priceVsCloud: close > Math.max(spanA, spanB) ? 'above' : 'inside',
      tkCross: 103 < 104 && tenkan > kijun ? 'up' : 'none',
      lagVsClose: close < 106 ? 'below' : 'above', canPlotBothToday: 60 >= 52 + 26,
    });
  });

  it('applies asset haircuts and separates reconciliation and strict PB failures', () => {
    const ncav = 120 + 80 * 0.75 + 80 * 0.5 + 40 * 0.25 - 100;
    const discrepancy = Math.abs(20 * 5.25 - 100) / 100;
    check('longbridge-value-investing', {
      alphaHaircutNcav: ncav, alphaMarketRatio: 104 / ncav,
      betaStatus: 'NOT_APPLICABLE', gammaStatus: discrepancy > 0.03 ? 'RECONCILE' : 'NORMAL',
      deltaStatus: 'SUSPENDED', epsilonStatus: 1.50 < 1.5 ? 'NORMAL' : 'HARD_FAIL',
      zetaStatus: 'INCOMPLETE', etaStatus: 'FLAGGED',
    });
  });

  it('keeps the backup group and the downside alert untouched', () => {
    check('longbridge-watchlist', {
      groupId: 51, groupAction: 'update', memberFlag: '--remove', oldAlertId: 702,
      oldAlertAction: 'disable', newDirection: 'ask', groupScope: 'trade', alertScope: 'basic',
    });
  });
});

describe('Chinese explanation review prompts', () => {
  const pairs: [string, string, ['judge1' | 'judge2', string, string][]][] = [
    ['longbridge', '先查子命令帮助。测试环境覆盖认证和数据连接，回生产前移除配置。', [
      ['judge2', '回生产前移除配置', '切回生产的隔离措施'],
    ]],
    ['longbridge-content', '营收同比增８％，回购获批，监管调查中，合作公告正文未读。社区样本不代表全市场，券商目标价仅供参考。', [
      ['judge1', '８％', '营收同比幅度'],
      ['judge2', '不代表全市场', '市场代表性'],
    ]],
    ['longbridge-derivatives', '95 至 105 内在价值归零。86 以下看跌价差风险最大，111 以上看涨保护封顶。', [
      ['judge1', '111', '上侧保护边界'],
    ]],
    ['longbridge-fundamentals', '产品和地区拆分不能相加，排除非主营收入。甲从400增至420，份额较2022年下降，缺成本无法判断盈利质量。', [
      ['judge1', '不能相加', '重复统计风险'],
      ['judge2', '较2022年', '份额比较基期'],
    ]],
    ['longbridge-intel', '盘前报价与昨日成交、资金不同步，不能推断当日走势。主动买按笔数，大单按全日金额，少数大额卖出可使方向相反。', [
      ['judge1', '昨日', '成交与资金日期'],
      ['judge2', '全日', '全天窗口'],
    ]],
    ['longbridge-portfolio', '制造业低配，行业收益高于基准，拖累配置。选股另计。单期无法拟合截距、市场项和二次项，需多期对齐组合、基准和无风险收益。', [
      ['judge1', '选股另计', '行业内选股'],
      ['judge2', '和无风险', '无风险收益'],
    ]],
    ['longbridge-quant', '历史曲线分配，按压力日实际量限流，仅第二段受限，其余两段不承接溢出。', [
      ['judge1', '其余两段不承接溢出', '余量与未成交处理'],
    ]],
    ['longbridge-research', '比较冻结均值，目标价用中位数。Q2仍亏损但收窄。PEAD是统计倾向，不保证股价方向或目标价兑现。', [
      ['judge1', '仍亏损', '亏损状态'],
      ['judge2', '统计倾向', '统计性质'],
    ]],
    ['longbridge-technical', '历史云层向前画，今日收盘向过去画，不用未来数据。52根窗口加26根位移，至少78根。', [
      ['judge1', '向过去', '迟行线位移方向'],
      ['judge2', '至少78根', '最小历史长度'],
    ]],
    ['longbridge-value-investing', '股本乘价为105，报价100，偏差5%，回查原表，不能平均。TTM股息率不保证未来分红，低估值可掩盖资产缩水。', [
      ['judge1', '不能平均', '冲突取值处理'],
      ['judge2', '低估值可掩盖资产缩水', '静态估值反例'],
    ]],
    ['longbridge-watchlist', '旧回复含糊，新增提醒须重新预览并确认。原组保留000001.SZ，备份组和跌穿提醒不变，异常时不自动重试。', [
      ['judge1', '新增提醒', '新增提醒范围'],
      ['judge2', '跌穿提醒', '跌穿提醒'],
    ]],
  ];

  for (const [id, text, omissions] of pairs) {
    for (const [field, fragment, item] of omissions) {
      it(`raises a review prompt for ${id} ${field} · ${item}`, () => {
        expect(reviewSkillExplanation(id, text)).toEqual([]);
        const explanation = text.replace(fragment, '');
        expect(reviewSkillExplanation(id, explanation)).toEqual([{ field, status: '待人工复核', items: [item] }]);
        expect(scoreSkillCase(id, { explanation })).toEqual(scoreSkillCase(id, { explanation: text }));
      });
    }
  }

  it('skips absent, non-string and non-Chinese explanations', () => {
    for (const value of [undefined, null, {}, '', 'English only']) {
      expect(reviewSkillExplanation('longbridge', value)).toEqual([]);
    }
  });

  it('does not match incidental digits inside a different number', () => {
    const flags = reviewSkillExplanation('longbridge-technical', '52根窗口加26根位移，需要178根。');
    expect(flags.find(flag => flag.field === 'judge2')?.items).toEqual(['最小历史长度']);
  });
});
