import { setTimeout as wait } from 'node:timers/promises';
import { matchMethod, type ResearchRequestV1, type RolloutTask, type ReleaseVersion } from '@finagent/core';
import { createCapabilityRegistry } from '../capabilities/index.ts';
import { createCompanyProfileCapability } from '../capabilities/manifests/company-profile.ts';
import { buildSamples, hash } from '../evaluation/drill-data.ts';
import { decide } from '../evaluation/drill-runner.ts';
import { ResearchReportRepository } from '../research/repository.ts';
import { ResearchService } from '../research/service.ts';
import { LocalResearchSynthesizer } from '../research/synthesizer-local.ts';
import { JsonFileStore } from '../storage/json-file-store.ts';

export const applications = buildSamples([
  ['600305.SH','sales-distribution','shipment','消费品渠道库存增加能否说明终端需求下降？','库存包含新设网点备货。','经销商预付比例已由55%调整为25%。',1583],
  ['002507.SZ','expenses','regional','食品销售费用上升意味着渠道销量增加吗？','销售费用含新区域投入。','经销商付款期限已由25天变更为40天。',2301],
  ['600298.SH','receipts','numeric','本年营业收入是多少元？','收入单位为人民币元。','经销商沿用原付款方式。',3025],
],2025,'T');
const isolated = (store: JsonFileStore,id: string,pin?:string) => new ResearchReportRepository(
  new JsonFileStore(store.resolve('rollout/tasks/'+id)),pin);

export async function archivedReport(store: JsonFileStore,task: RolloutTask) {
  if (!task.reportId || task.state !== 'complete') throw Error('report');
  const report = await isolated(store,task.id,task.pin).getReport(task.reportId);
  if (!report || hash(report) !== task.digest || report.plan?.methodPin !== task.pin) throw Error('report');
  return report;
}

// Every task has its own durable ResearchService and repository. Pause/rollback
// change admission only; an accepted task revalidates its signed pin on each read.
export async function runApplication(store: JsonFileStore, task: RolloutTask, pause: boolean,
  authorize: () => Promise<ReleaseVersion | undefined>): Promise<RolloutTask> {
  const { symbol, question, file } = applications[task.sample];
  if (symbol !== task.symbol || question !== task.question) throw Error('scope');
  const request: ResearchRequestV1 = { version:1, symbol, question, timeZone:'Asia/Shanghai', mode:'standard',
    strategyId:'value', allowedSources:['company'], model:'local', options:{ tools:['company.profile'], decision:'single', probe:true },
    budget:{ toolCalls:1, modelCalls:4 }, filingRefs:[{documentId:file.document.id,segmentId:file.segments[0].id}],
    permissions:{ personalNotes:false, externalModel:false, portfolio:false } };
  const repository = isolated(store,task.id,task.pin);
  let service: ResearchService;
  let runId = task.runId;
  let pending: ReturnType<ResearchService['control']> | undefined;
  const registry = createCapabilityRegistry([createCompanyProfileCapability({
    async getStaticInfo(input) {
      if (input !== symbol) throw Error('scope');
      if (pause) {
        // Request a real pause during the public read. Complete this in-flight
        // capability only after the pause intent is durable.
        if (!runId) throw Error('start');
        pending = service.control(runId,{action:'pause'});
        void pending.catch(() => undefined);
        for (let i=0; !(await repository.getCheckpoint(runId))?.pauseRequested; ++i) {
          if (i >= 500) throw Error('pause');
          await wait(10);
        }
      }
      return { symbol, name:'演练样本', lotSize:100, currency:'CNY', exchange:symbol.endsWith('SH')?'SSE':'SZSE' };
    },
  })]);
  service = new ResearchService({ registry, repository, synthesizer:new LocalResearchSynthesizer(),
    getSourceConfig:async () => hash(file),
    assertFilings:async plan => {
      if (plan.request.symbol !== symbol || plan.request.question !== question || plan.request.filingRefs?.length !== 1 ||
          plan.request.filingRefs[0].documentId !== file.document.id || plan.model.config !== hash(file)) throw Error('scope');
    },
    readSources:async () => [file],
    replaySearch:{ rankerId:'fts5-dice-v1', omitProbes:false, lanes:task.pin ? ['B'] : ['A','B'],
      decide:(q,rows) => decide(q,rows,false) },
    methods:{ async resolve(input) {
      const version = await authorize();
      if (!version) return;
      if (input.symbol !== symbol || input.question !== question || matchMethod(version.recipe,question) !== 'match' ||
          !task.pin || task.pin !== version.freeze) throw Error('pin');
      return {pin:task.pin,target:version.recipe.target};
    } },
  });
  if (runId) {
    const cp = await repository.getCheckpoint(runId);
    if (!cp || cp.summary.plan?.methodPin !== task.pin || hash(cp) !== task.digest) throw Error('checkpoint');
    await service.resume(runId);
  } else {
    const plan = await service.preview(request);
    if (plan.methodPin !== task.pin) throw Error('pin');
    runId = (await service.startRequest(request,plan.id,'zh-CN')).id;
  }
  for (let i=0; i<1200; i++) {
    const summary = await service.getRun(runId);
    if (summary?.status === 'paused' && pending) {
      await pending;
      const cp = await repository.getCheckpoint(runId);
      if (!cp || cp.summary.plan?.methodPin !== task.pin) throw Error('checkpoint');
      return { ...task, runId, state:'paused', digest:hash(cp) };
    }
    if (summary?.reportId) {
      const report = await service.getReport(summary.reportId);
      if (!report?.verification || report.verification.blocked || report.plan?.methodPin !== task.pin ||
          report.runStatus !== 'completed' || !report.retrieval?.probe) throw Error('report');
      const branches = report.retrieval.probe.branches;
      if (task.pin && (branches.length !== 1 || branches[0].lane !== 'B' || branches[0].target !== 'settlement' ||
          branches[0].state !== 'judged')) throw Error('dispatch');
      return { ...task, runId, state:'complete', reportId:report.id, digest:hash(report),
        targets:branches.map(b => b.target), added:report.probeReview?.added, confirmed:report.probeReview?.termsConfirmed };
    }
    if (summary && ['failed','cancelled','interrupted','waiting_approval'].includes(summary.status)) throw Error('execution');
    await wait(25);
  }
  await service.cancel(runId);
  throw Error('timeout');
}
