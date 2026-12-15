// Development set only. Locations were read from the two originals before ranking.
// For a paired run, hold files, publication dates, scope, top K and budget fixed.
export const benchmark = {
  id: 'filing-keywords-zh-v1', symbol: '600519.SH',
  hashes: ['ca10d0e4fb3a1e4e9f258c04fc4c62000968f337a9b0bf6f714d4f153536d363',
    '96ba51ebf414f841bce79b3ba019927df2f795142392e12e96a9d559e96ebb9b'],
  dates: ['2026-04-25', '2026-10-31'], periods: ['2026-03-31', '2026-09-30'],
  cutoff: '2026-11-01', budget: { rounds: 1, k: 6, modelCalls: 0, externalCalls: 0, cost: 0 },
  cases: [
    { q: '贵州茅台合同负债', gold: ['0:p7-s3', '1:p7-s9'] },
    { q: '茅台营收', gold: ['0:p1-s23', '1:p1-s23'] },
    { q: '数字营销平台', gold: ['0:p3-s21', '1:p3-s29'] },
    { q: '销售收现', gold: ['0:p10-s40', '1:p10-s51'] },
    { q: '600519 存货', gold: ['0:p6-s7', '1:p6-s12'] },
    { q: '归母净利润', gold: ['0:p1-s31', '1:p1-s33'] },
    { q: '销售费用', gold: ['0:p8-s58', '1:p8-s69'] },
    { q: '合同负债与营业收入', gold: ['0:p7-s3', '1:p7-s9', '0:p1-s23', '1:p1-s23'] },
    { q: '合同负债', cutoff: '2026-06-30', gold: ['0:p7-s3'] },
    { q: '数字营销平台', cutoff: '2026-06-30', gold: ['0:p3-s21'] },
    { q: '合同负债', cutoff: '2026-04-24', refuse: true },
    { q: '经销商付款条件变更条款', refuse: true },
    { q: '合同负债变化是否证明需求走弱', refuse: true },
    { q: '预收款项能否直接等同合同负债', refuse: true },
    { q: '股价上涨是否由营销平台导致', refuse: true },
  ],
};
