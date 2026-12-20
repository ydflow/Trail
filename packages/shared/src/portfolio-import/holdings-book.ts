import { isMainlandStockSymbol, shanghaiTime, type HoldingCommand, type HoldingView,
  type PortfolioSnapshot, type Quote } from '@finagent/core';
import { z } from 'zod';
import { accountHoldings, parseHoldings, valueHoldings, type HoldingSnapshot } from './holdings.ts';

const command=z.union([
  z.object({action:z.enum(['read','pick','confirm','cancel','undo','account','manual','refresh','snapshot','reset'])}).strict(),
  z.object({action:z.literal('privacy'),hidden:z.boolean()}).strict(),
  z.object({action:z.literal('shock'),symbol:z.string().max(14),value:z.number().finite().min(-100).max(100)}).strict(),
]);
const day=86400000;

// No order, account mutation, file path or arbitrary quote call is exposed.
interface Services {
  load():Promise<string|undefined>;
  persist(data:string):Promise<void>;
  now():number;
  readAccount():Promise<PortfolioSnapshot>;
  quote(symbol:string):Promise<Quote>;
}

interface History { current?:HoldingSnapshot; previous?:HoldingSnapshot; undo:boolean }
export class HoldingsBook {
  private history?:History;
  private draft?:ReturnType<typeof parseHoldings>;
  private account?:HoldingSnapshot;
  private revalued?:{snapshot:HoldingSnapshot; oldest:number};
  private hidden=true;
  private shocks:Record<string,number>={};
  private queue=Promise.resolve();

  constructor(private readonly services:Services) {}

  run(input:unknown,pick?:()=>Promise<string|undefined>):Promise<HoldingView> {
    const request=command.safeParse(input);
    if(!request.success) return Promise.reject(new Error('Invalid portfolio action'));
    const task=this.queue.then(()=>this.apply(request.data,pick));
    this.queue=task.then(()=>{},()=>{});
    return task;
  }

  private async replace(history:History) {
    await this.services.persist(JSON.stringify(history));
    this.history=history;
    this.draft=undefined;
    this.account=undefined;
    this.reset();
  }
  private reset(){
    this.shocks={};this.revalued=undefined;
  }
  private async refresh(base:HoldingSnapshot) {
    const positions=base.lots.filter(item=>item.symbol!=='CASH');
    if(base.issue || (base.source==='account' && valueHoldings(base,{},true).issue)) return false;
    if(!positions.length || base.lots.some(r=>r.currency!=='CNY'||(r.symbol!=='CASH'&&!isMainlandStockSymbol(r.symbol)))) return false;
    const snapshot:HoldingSnapshot={source:'quotes',lots:[],at:'',impliedZeroCash:base.impliedZeroCash};
    let oldest=this.services.now(),latest=0;
    for(const row of base.lots) {
      if(row.symbol==='CASH'){snapshot.lots.push(row);continue;}
      const q=await this.services.quote(row.symbol).catch(()=>undefined);
      const ts=(q?.timestamp??0)*1000;
      const now=this.services.now();
      const issue=!q || q.symbol!==row.symbol || !Number.isFinite(q.lastPrice) || q.lastPrice<=0 ? 'missingPrice' :
        q.timestampUnverified || !Number.isFinite(ts) || ts<=0 || ts>now || now-ts>day ? 'stale' : undefined;
      if(!issue) {oldest=Math.min(oldest,ts);latest=Math.max(latest,ts);}
      snapshot.lots.push({...row,issue,price:issue?undefined:q?.lastPrice,prev:issue?undefined:q?.prevClose});
    }
    if(latest) {
      const start=shanghaiTime(oldest/1000), end=shanghaiTime(latest/1000);
      snapshot.at=start===end?start:start+' – '+end;
      if(start.slice(0,10)!==end.slice(0,10)) snapshot.issue='mixedTime';
    }
    this.revalued={snapshot,oldest};
    return true;
  }
  private async apply(request:HoldingCommand,pick?:()=>Promise<string|undefined>):Promise<HoldingView> {
    if(!this.history) {
      const raw=await this.services.load();
      this.history=raw ? JSON.parse(raw) as History : {undo:false};
    }
    const history=this.history;
    const base=this.account??history.current;
    let notice:HoldingView['notice'];
    switch(request.action){
      case 'pick': {
        this.draft=undefined;
        try {
          const text=await pick?.();
          if(text==null) break;
          const draft=parseHoldings(text,this.services.now());
          if(JSON.stringify(draft.snapshot)===JSON.stringify(history.current)) notice='duplicate';
          else this.draft=draft;
        } catch(e) {
          notice=e instanceof Error && (e.message==='conflict'||e.message==='limit')?e.message:'invalid';
        }
        break;
      }
      case 'confirm':
        if(!this.draft) throw new Error('No preview');
        await this.replace({current:this.draft.snapshot,previous:history.current,undo:true});
        notice='saved';break;
      case 'cancel':this.draft=undefined;break;
      case 'undo':
        if(!history.undo || this.account || this.draft) throw new Error('No manual import to undo');
        await this.replace({current:history.previous,undo:false});
        notice='undone';break;
      case 'privacy': this.hidden=request.hidden;break;
      case 'account':
        try {
          this.account=accountHoldings(await this.services.readAccount());
          this.reset();this.draft=undefined;
        } catch {notice='unavailable';}
        break;
      case 'manual':this.account=undefined;this.reset();break;
      case 'refresh':
        if(!base || !await this.refresh(base)) notice='unsupported';
        break;
      case 'snapshot':this.revalued=undefined;break;
      case 'shock':
        if(request.symbol==='CASH'||!base?.lots.some(r=>r.symbol===request.symbol)) throw new Error('Invalid holding');
        this.shocks[request.symbol]=request.value;break;
      case 'reset':this.shocks={};break;
      case 'read':break;
    }
    if(this.revalued && this.services.now()-this.revalued.oldest>day) this.revalued.snapshot.issue='stale';
    const source=this.revalued?.snapshot??this.account??this.history.current;
    return {hidden:this.hidden,undo:this.history.undo&&!this.account,manual:!this.account,notice,
      current:source && valueHoldings(source,this.shocks,this.hidden),
      preview:this.draft && valueHoldings(this.draft.snapshot,{},this.hidden),
      duplicates:this.draft?.duplicates,fields:this.draft?.fields};
  }
}
