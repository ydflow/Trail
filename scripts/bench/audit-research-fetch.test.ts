import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { audit, median, observedConcurrency, strictPayload } from './audit-research-fetch.ts';
import { eligiblePair } from './trial.ts';

const trial = (id: string) => ({
  symbol: 'AAPL.US', strategyId: 'value', status: 'completed', fetchMs: 100, planned: [id],
  evidenceCount: 1, semanticPayloadsValid: true, sourceAttributionValid: true,
  synthesisInput: { plannedCapabilities: [id], bundleCapabilityIds: [id] },
  traces: [{ capabilityId: id, status: 'success' }],
});
// One serial/parallel pair: 200 ms -> 50 ms, a 75% reduction. A non-completed status leaves no eligible pair.
function auditFixture(status:string,summary:{eligiblePairs:number;serialMs:number|null;parallelMs:number|null;reductionOfMediansPct:number|null}){
  const dir=mkdtempSync(join(tmpdir(),'research-audit-'));
  try {
    const data = trial('company.dividends');
    writeFileSync(join(dir,'data.json'),'[]');
    const row=(mode:string,fetchMs:number)=>JSON.stringify({...data,trialId:mode,caseId:'a',round:1,warmup:false,mode,fetchMs,status,
      traces:[{...data.traces[0],submittedMs:0,startedMs:0,finishedMs:1,payloadFile:'data.json',
        payloadHash:createHash('sha256').update('[]').digest('hex')}],maxActive:1});
    writeFileSync(join(dir,'manifest.json'),JSON.stringify({sourceHashes:{},protocol:{repeats:1,warmupPairsPerCase:0,cases:[{id:'a'}]}}));
    writeFileSync(join(dir,'trials.jsonl'),[row('serial',200),row('parallel',50)].join('\n'));
    writeFileSync(join(dir,'summary.json'),JSON.stringify({eligiblePairs:summary.eligiblePairs,serial:{medianMs:summary.serialMs},
      parallel:{medianMs:summary.parallelMs},reductionOfMediansPct:summary.reductionOfMediansPct}));
    return audit(dir);
  } finally { rmSync(dir,{recursive:true,force:true}); }
}
describe('benchmark evidence validation',()=>{
  it('excludes mismatched plans, incomplete synthesis input and failures even with optimistic flags', () => {
    const a = trial('company.profile');
    expect(eligiblePair(a, a)).toBe(true);
    expect(eligiblePair(a, trial('company.earnings'))).toBe(false);
    expect(eligiblePair(a, { ...a, symbol: 'NVDA.US' })).toBe(false);
    expect(eligiblePair(a, { ...a, strategyId: 'growth' })).toBe(false);
    expect(eligiblePair(a, { ...a, synthesisInput: { ...a.synthesisInput, bundleCapabilityIds: [] } })).toBe(false);
    expect(eligiblePair(a, { ...a, traces: [{ capabilityId: 'company.profile', status: 'failed' }] })).toBe(false);
    expect(eligiblePair(a, { ...a, evidenceCount: 0 })).toBe(false);
    expect(eligiblePair(a, { ...a, fetchMs: Infinity })).toBe(false);
  });
  it('accepts a summary whose reduction matches the raw records',()=>{
    const result=auditFixture('completed',{eligiblePairs:1,serialMs:200,parallelMs:50,reductionOfMediansPct:75});
    expect(result.errors).toEqual([]); expect(result.reductionOfMediansPct).toBe(75);
  });
  it('names reductionOfMediansPct when the summary disagrees with the raw records',()=>{
    const result=auditFixture('completed',{eligiblePairs:1,serialMs:200,parallelMs:50,reductionOfMediansPct:99});
    expect(result.errors).toEqual(['summary does not match raw JSONL: reductionOfMediansPct']);
  });
  it('accepts a null reduction only when no pair is eligible',()=>{
    const empty={eligiblePairs:0,serialMs:null,parallelMs:null};
    const result=auditFixture('failed',{...empty,reductionOfMediansPct:null});
    expect(result.errors).toEqual([]); expect(result.reductionOfMediansPct).toBeNull();
    expect(result.failureRuns).toBe(2);
    expect(auditFixture('failed',{...empty,reductionOfMediansPct:99}).errors).toEqual(['summary does not match raw JSONL: reductionOfMediansPct']);
  });
  it('calculates odd/even medians without reordering raw input',()=>{
    const xs=[9,1,4]; expect(median(xs)).toBe(4); expect(xs).toEqual([9,1,4]); expect(median([2,8])).toBe(5); expect(median([])).toBeNull();
  });
  it('rejects financial statement shells without numeric financial data',()=>{
    expect(strictPayload('company.financials',{symbol:'AAPL.US',statements:{IS:{},BS:{},CF:{}}})).toBe(false);
    const statement={indicators:[{accounts:[{field:'Revenue',values:[{value:100}]}]}]};
    expect(strictPayload('company.financials',{symbol:'AAPL.US',statements:{IS:statement,BS:statement,CF:statement}})).toBe(true);
  });
  it('rejects empty news/forecasts and unrecognized payloads',()=>{
    expect(strictPayload('research.news',[])).toBe(false);expect(strictPayload('company.earnings',[])).toBe(false);
    expect(strictPayload('company.earnings',[{epsMean:'12'}])).toBe(false);
    expect(strictPayload('company.dividends',[])).toBe(true);expect(strictPayload('unknown',{})).toBe(false);
  });
  const financials = (indicators: unknown[]) => {
    const statement = { indicators };
    return { symbol: 'TEST', statements: { IS: statement, BS: statement, CF: statement } };
  };
  const nullPayloads: [string, unknown][] = [
    ['research.news', [null]],
    ['market.kline', [null, null]],
    ['company.earnings', [null]],
    ['company.financials', financials([null])],
    ['company.financials', financials([{ accounts: [null] }])],
    ['company.financials', financials([{ accounts: [{ field: 'Revenue', values: [null] }] }])],
  ];
  it.each(nullPayloads)('rejects null entries in %s', (id, payload) => {
    expect(strictPayload(id, payload)).toBe(false);
  });
  it('still accepts zero-valued results and valid indicators alongside nulls', () => {
    expect(strictPayload('company.earnings', [{ epsMean: 0 }])).toBe(true);
    expect(strictPayload('market.kline', [{ close: 0, timestamp: 0 }, { close: 0, timestamp: 1 }])).toBe(true);
    expect(strictPayload('research.news', [{ title: 'Example', timestamp: 0 }])).toBe(true);
    expect(strictPayload('company.financials', financials([
      null,
      { accounts: [null, { field: 'Revenue', values: [null, { value: 0 }] }] },
    ]))).toBe(true);
  });
  it('records a bad payload, excludes its pair, and keeps auditing the next pair', () => {
    const dir = mkdtempSync(join(tmpdir(), 'research-audit-'));
    try {
      const capabilityId = 'research.news';
      const row = (round: number, mode: 'serial' | 'parallel', invalid = false) => {
        const trialId = `${round}-${mode}`;
        const payloadFile = `${trialId}.json`;
        const raw = JSON.stringify(invalid ? [null] : [{ title: 'Example', timestamp: 0 }]);
        writeFileSync(join(dir, payloadFile), raw);
        return JSON.stringify({
          trialId, caseId: 'a', round, warmup: false, mode, maxActive: 1,
          ...trial(capabilityId), fetchMs: mode === 'serial' ? 200 : 50,
          traces: [{
            capabilityId, status: 'success', payloadFile,
            payloadHash: createHash('sha256').update(raw).digest('hex'),
            submittedMs: 0, startedMs: 0, finishedMs: 10,
          }],
        });
      };
      writeFileSync(join(dir, 'manifest.json'), JSON.stringify({
        sourceHashes: {}, protocol: { repeats: 2, warmupPairsPerCase: 0, cases: [{ id: 'a' }] },
      }));
      writeFileSync(join(dir, 'trials.jsonl'), [
        row(1, 'serial', true), row(1, 'parallel'), row(2, 'serial'), row(2, 'parallel'),
      ].join('\n'));
      writeFileSync(join(dir, 'summary.json'), JSON.stringify({
        eligiblePairs: 1, serial: { medianMs: 200 }, parallel: { medianMs: 50 },
        reductionOfMediansPct: 75,
      }));

      const result = audit(dir);
      expect(result.errors).toEqual([]);
      expect(result.payloadFailures).toEqual([{ trialId: '1-serial', capabilityId }]);
      expect(result.pairs.map(pair => pair.eligible)).toEqual([false, true]);
      const cli = Bun.spawnSync([process.execPath, join(import.meta.dir, 'audit-research-fetch.ts'), dir]);
      expect(cli.exitCode).toBe(1);
      expect(JSON.parse(cli.stdout.toString()).payloadFailures).toEqual(result.payloadFailures);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('recomputes overlap rather than trusting a claimed concurrency number',()=>{
    expect(observedConcurrency([{startedMs:0,finishedMs:2},{startedMs:1,finishedMs:3}])).toBe(2);
    expect(observedConcurrency([{startedMs:0,finishedMs:2},{startedMs:2,finishedMs:3}])).toBe(1);
  });
  it('reproduces the published metric from every committed pair',()=>{
    const dir=resolve(import.meta.dir,'../../docs/benchmarks/evidence/2026-10-19');
    const rows=readFileSync(resolve(dir,'pairs.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(line=>line.split(','));
    expect(rows).toHaveLength(30);
    expect(rows.every(row=>row[2]==='true'&&row[6]==='true')).toBe(true);
    const serial=median(rows.map(row=>Number(row[3])))!;
    const parallel=median(rows.map(row=>Number(row[4])))!;
    expect(serial).toBeCloseTo(4540.24945,5);
    expect(parallel).toBeCloseTo(1344.1344,5);
    expect((1-parallel/serial)*100).toBeCloseTo(70.3951420554655,8);
    const raw=readFileSync(resolve(dir,'trials.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line));
    expect(raw.filter(row=>!row.warmup)).toHaveLength(60);
    expect(raw.filter(row=>!row.warmup).reduce((n,row)=>n+row.traces.length,0)).toBe(220);
  });
});

it('excludes damaged evidence and invalid identities but still measures the next complete pair', () => {
  const dir = mkdtempSync(join(tmpdir(), 'trail-bench-damage-'));
  try {
    const damage = ['hash', 'absent', 'truncated', 'missing file', 'wrong case', 'blank strategy',
      'bad clock', 'overlap', 'negative duration', 'invalid flag', 'intact'];
    const digest = (data: string) => createHash('sha256').update(data).digest('hex');
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({
      sourceHashes: {}, protocol: { repeats: damage.length, warmupPairsPerCase: 0,
        cases: [{ id: 'a', symbol: 'AAPL.US', strategyId: 'value' }] },
    }));
    writeFileSync(join(dir, 'summary.json'), JSON.stringify({
      eligiblePairs: 1, serial: { medianMs: 200 }, parallel: { medianMs: 50 }, reductionOfMediansPct: 75,
    }));
    writeFileSync(join(dir, 'ok.json'), '[]');
    writeFileSync(join(dir, 'broken.json'), '[1,');
    const lines = damage.flatMap((kind, i) => ['serial', 'parallel'].map(mode => {
      const data = trial('company.dividends');
      if (kind === 'wrong case') data.symbol = 'WRONG.US';
      if (kind === 'blank strategy') data.strategyId = ' ';
      const defect = mode === 'serial' ? kind : '';
      const payloadFile = defect === 'absent' ? undefined : defect === 'missing file'
        ? 'missing.json' : defect === 'truncated' ? 'broken.json' : 'ok.json';
      return JSON.stringify({
        ...data, trialId: mode + i, caseId: 'a', round: i + 1, warmup: false, mode,
        fetchMs: mode === 'parallel' ? 50 : defect === 'bad clock' ? 1 : 200,
        maxActive: defect === 'overlap' ? 2 : 1,
        traces: [{ ...data.traces[0], submittedMs: 0, startedMs: defect === 'negative duration' ? 20 : 1,
          finishedMs: 10, payloadFile, payloadValid: defect !== 'invalid flag',
          payloadHash: digest(defect === 'truncated' ? '[1,' : defect === 'hash' ? '[1]' : '[]') }],
      });
    }));
    const input = ['{"trialId":', '{"trialId":"without-traces"}', ...lines];
    writeFileSync(join(dir, 'trials.jsonl'), input.join('\n'));
    const result = audit(dir);
    expect(result.measuredRuns).toBe(lines.length);
    expect(result.unreadableRecords).toBe(2);
    expect(result.errors).toContain('invalid trial record on line 1');
    expect(result.errors).toContain('invalid trial record on line 2');
    expect(result.pairs.map(pair => pair.eligible)).toEqual(damage.map(kind => kind === 'intact'));
    expect(result.eligiblePairs).toBe(1);
    expect(result.reductionOfMediansPct).toBe(75);
    expect(result.errors).toContain('payload hash mismatch: serial0/company.dividends');
    expect(result.errors.some(error => error.includes('summary does not match'))).toBe(false);

    const manifest = join(dir, 'manifest.json');
    const protocol = JSON.parse(readFileSync(manifest, 'utf8')).protocol;
    writeFileSync(manifest, JSON.stringify({ protocol, sourceHashes: { 'required.ts': 'missing' } }));
    expect(audit(dir).eligiblePairs).toBe(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('requires a nonempty instrument and strategy even if both trial rows omit the same field', () => {
  const sample = trial('company.profile');
  for (const invalid of [{ ...sample, symbol: '' }, { ...sample, strategyId: ' ' },
    { ...sample, traces: [{ ...sample.traces[0]!, payloadValid: false }] }]) {
    expect(eligiblePair(invalid, invalid)).toBe(false);
  }
});
