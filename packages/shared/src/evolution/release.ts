import { randomUUID } from 'node:crypto';
import { Type } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import {
  matchMethod, type LabConfig, type MethodRecipe, type ReleaseInput, type ReleaseVersion, type ReleaseView, type RolloutTask,
} from '@finagent/core';
import { hash, samples } from '../evaluation/drill-data.ts';
import { model } from '../evaluation/drill-runner.ts';
import { scorer } from '../evaluation/drill-score.ts';
import { cohorts, passes, policy, qualify, verifyExercise } from '../evaluation/release-evaluation.ts';
import type { MethodLibrary } from '../research/methods.ts';
import type { JsonFileStore } from '../storage/json-file-store.ts';
import { applications, archivedReport, runApplication } from './application.ts';
import { labCommand } from './lab.ts';
import { denied, transact } from './release-store.ts';

const uuid = Type.String({pattern:'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'});
const id = Type.String({pattern:'^[a-f0-9]{64}$'});
const revision = Type.Integer({ minimum:0 });
const one = (...values: string[]) => Type.Union(values.map(v => Type.Literal(v)));
const strict = { additionalProperties:false };
const schema = Type.Union([
  Type.Object({action:one('load')},strict),
  Type.Object({action:one('practice'),revision},strict),
  Type.Object({action:one('evaluate'),revision,methodId:uuid},strict),
  Type.Object({action:one('nominate'),revision,experiment:uuid,methodId:Type.Optional(uuid),combinations:Type.Boolean()},strict),
  Type.Object({action:one('freeze','open','submit','pause','resume','rollback'),revision,id},strict),
  Type.Object({action:one('approve','reject'),revision,id,token:uuid},strict),
  Type.Object({action:one('apply'),id,pause:Type.Boolean(),sample:Type.Integer({minimum:0, maximum:applications.length-1})},strict),
  Type.Object({action:one('continue','report'),task:uuid},strict),
  Type.Object({action:one('feedback'),task:uuid,value:one('helpful','revise')},strict),
]);
type Methods = Pick<MethodLibrary,'command'>;
type Preparation = Extract<ReleaseInput,{action:'practice'|'evaluate'|'nominate'}>;
const freeze = (v:ReleaseVersion) => hash([v.id,v.parent,v.sourceHash,v.recipe,v.config,v.dev,v.regression,
  v.model,v.scorer,v.policy,v.cohort,cohorts.get(v.cohort ?? ''),hash(applications)]);
const approval = (v:ReleaseVersion) => hash([v.freeze,v.holdout,'practice-only',2]);

async function resolveSource(store:JsonFileStore, methods: Methods, cmd:Preparation, index:number) {
  if (cmd.action === 'practice') {
    const recipe:MethodRecipe = {trigger:'channel',target:'settlement',counter:'timing',skip:index%2 ? 'direct':'numeric'};
    const config:LabConfig = {trigger:recipe.trigger,target:recipe.target,tool:'single',ranker:'dice',expansion:false,counter:true};
    return {source:'practice' as const,sourceId:'C03',sourceHash:hash([recipe,config,policy]),recipe,config};
  }
  if (cmd.action === 'evaluate') {
    const draft = (await methods.command({action:'list'})).find(r => r.id === cmd.methodId && r.state === 'draft');
    if (!draft) throw denied();
    const {trigger,target} = draft.recipe;
    return {source:'draft' as const,sourceId:draft.id,sourceHash:hash(draft),recipe:draft.recipe,config:{trigger,target}};
  }
  const {run,source} = await labCommand(store,methods,{action:'load',methodId:cmd.methodId,
    combinations:cmd.combinations,id:cmd.experiment});
  const selected = run?.candidates.find(c => c.reason === 'selected');
  if (!run || run.state !== 'complete' || !selected || selected.config.trigger === 'auto' ||
      selected.config.target === 'auto' || selected.config.tool === 'multi' || selected.config.ranker === 'cosine') throw denied();
  const recipe = {...source,trigger:selected.config.trigger,target:selected.config.target};
  return {source:'lab' as const,sourceId:run.id+'/'+selected.id,sourceHash:hash([run.manifest,selected]),recipe,config:selected.config};
}

async function validate(store:JsonFileStore, v: ReleaseVersion, approved = false) {
  if (v.source !== 'practice' || v.model !== model || v.scorer !== scorer || v.policy !== policy ||
      v.sourceHash !== hash([v.recipe,v.config,policy]) || v.dev.snapshot !== hash(samples('development')) ||
      !passes(v.dev) || !passes(v.regression) || (v.freeze && v.freeze !== freeze(v)) ||
      (approved && (!passes(v.holdout) || !v.freeze || v.approval !== approval(v)))) throw denied();
  for (const evidence of [v.dev,v.regression,v.holdout]) {
    if (evidence && hash(await store.read('rollout/evidence/'+evidence.id+'.json',null)) !== evidence.digest) throw denied();
  }
}

async function apply(store:JsonFileStore, cmd:Extract<ReleaseInput,{action:'apply'}>|{action:'continue';task:string}) {
  const task = await transact(store,async (state,save) => {
    if (cmd.action === 'continue') {
      const existing = state.tasks.find(t => t.id === cmd.task);
      if (existing?.state !== 'paused') throw denied();
      existing.state = 'running';
      await save('continue',existing.version,existing.id);
      return existing;
    }
    const v = state.versions[0];
    if (!v || v.id !== cmd.id || !['active','paused','rolledBack'].includes(v.stage)) throw denied();
    await validate(store,v,true);
    const {symbol,question} = applications[cmd.sample];
    const issued = state.tasks.filter(t => t.pin === v.freeze).length;
    const eligible = v.stage === 'active' && issued < 2 && matchMethod(v.recipe,question) === 'match';
    const entry:RolloutTask = {id:randomUUID(),version:eligible?v.version:0,at:Date.now(),state:'running',
      pin:eligible?v.freeze:undefined, symbol,question,sample:cmd.sample};
    state.tasks.unshift(entry);
    await save('apply',entry.version,entry.id);
    return entry;
  });
  const authorize = () => transact(store,async state => {
    const saved = state.tasks.find(t => t.id === task.id);
    if (!saved || saved.state !== 'running' || hash(saved) !== hash(task)) throw denied();
    if (!task.pin) return;
    const version = state.versions.find(v => v.freeze === task.pin && v.version === task.version);
    if (!version || !['active','paused','rolledBack'].includes(version.stage)) throw denied();
    await validate(store,version,true);
    return version;
  });
  let result: RolloutTask;
  try {
    result = await runApplication(store,task,cmd.action === 'apply' && cmd.pause,authorize);
  } catch {
    result = {...task,state:'failed'};
  }
  return transact(store,async (state,save) => {
    const i = state.tasks.findIndex(t => t.id === task.id);
    if (i < 0 || hash(state.tasks[i]) !== hash(task)) throw denied();
    state.tasks[i] = result;
    await save(cmd.action,result.version,result.id);
    return state;
  });
}

export async function releaseCommand(store: JsonFileStore, methods: Methods, input: unknown): Promise<ReleaseView> {
  if (!Value.Check(schema,input)) throw denied();
  const cmd = input as ReleaseInput;
  if (cmd.action === 'apply') return apply(store,cmd);
  if (cmd.action === 'continue') return apply(store,{action:'continue',task:cmd.task});
  return transact(store, async (state,save) => {
    if (cmd.action === 'load') {
      // Open owns the same lock throughout verification. A persisted intermediate
      // stage here means the host stopped after spending the single-use cohort.
      const interrupted = state.versions[0];
      if (interrupted?.stage === 'checking') {
        interrupted.stage = 'blocked';
        await save('open',interrupted.version);
      }
      return state;
    }
    if ('task' in cmd) {
      const task = state.tasks.find(t => t.id === cmd.task);
      if (!task) throw denied();
      const report = await archivedReport(store,task);
      if (cmd.action === 'report') return {...state,report};
      if (cmd.action !== 'feedback' || task.feedback || !task.pin) throw denied();
      task.feedback = cmd.value;
      await save('feedback',task.version,task.id);
      return state;
    }
    if (state.revision !== cmd.revision) throw denied();
    const v = state.versions[0];
    if (cmd.action === 'practice' || cmd.action === 'nominate' || cmd.action === 'evaluate') {
      if (v && !['blocked','rejected','rolledBack'].includes(v.stage)) throw denied();
      const index = state.versions.filter(row => row.source === 'practice' && !!row.cohort).length;
      if (cmd.action === 'practice' && index >= cohorts.size) throw denied();
      const source = await resolveSource(store,methods,cmd,index);
      const evidence = await qualify(store,source.recipe,source.config,cmd.action === 'practice');
      if (hash(source) !== hash(await resolveSource(store,methods,cmd,index))) throw denied();
      const version = state.versions.length+1;
      const parent = v?.id ?? 'two-probe-v1';
      const id = hash([version,source,model,scorer,policy,evidence]);
      state.versions.unshift({ ...source,...evidence,version,parent,id,model,scorer,policy,createdAt:Date.now(),
        stage:source.source === 'practice' && passes(evidence.dev) && passes(evidence.regression) ? 'qualified':'blocked' });
      await save(cmd.action,version);
      return state;
    }
    if (!v || cmd.id !== v.id) throw denied();
    await validate(store,v,['active','paused'].includes(v.stage));
    if (cmd.action === 'freeze' && v.stage === 'qualified') {
      v.cohort = [...cohorts.keys()].find(k => !state.versions.some(other => other.cohort === k));
      if (!v.cohort) throw denied();
      v.freeze = freeze(v);
      v.stage = 'frozen';
    } else if (cmd.action === 'open' && v.stage === 'frozen' && v.freeze && v.cohort) {
      v.stage = 'checking';
      await save('open',v.version);
      try {
        v.holdout = await verifyExercise(store,v.recipe,v.config,v.cohort);
        v.stage = passes(v.holdout) ? 'verified':'blocked';
      } catch { v.stage = 'blocked'; }
    } else if (cmd.action === 'submit' && v.stage === 'verified' && passes(v.holdout)) {
      v.token = randomUUID();
      v.stage = 'submitted';
    } else if ((cmd.action === 'reject' || cmd.action === 'approve') && v.stage === 'submitted' &&
        v.token === cmd.token && passes(v.holdout) && v.freeze) {
      delete v.token;
      if (cmd.action === 'reject') v.stage = 'rejected';
      else { v.approval = approval(v); v.stage = 'active'; }
    } else if (cmd.action === 'pause' && v.stage === 'active') v.stage = 'paused';
    else if (cmd.action === 'resume' && v.stage === 'paused') v.stage = 'active';
    else if (cmd.action === 'rollback' && ['active','paused'].includes(v.stage)) v.stage = 'rolledBack';
    else throw denied();
    await save(cmd.action,v.version);
    return state;
  });
}
