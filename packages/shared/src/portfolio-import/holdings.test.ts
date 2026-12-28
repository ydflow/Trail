import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseHoldings, valueHoldings, accountHoldings } from './holdings.ts';
import { HoldingsBook } from './holdings-book.ts';
import { parseCsv } from './parsers.ts';
import type { PortfolioSnapshot, Quote } from '@finagent/core';

const now=Date.parse('2026-11-02T16:00:00+08:00');
const header='证券代码,证券名称,持仓数量,快照价,币种,汇率,基准时间,昨收\n';
const a='600519,贵州茅台,260,100,CNY,1,2026-11-02T15:00,98';
const b='300750.SZ,宁德时代,660,100,CNY,1,2026-11-02T15:00,102';
const cash='CASH,现金,8000,,CNY,1,2026-11-02T15:00,';
const csv=header+[a,b,cash].join('\n');
const parsed=()=>parseHoldings(csv,now).snapshot;
const shock={'600519.SH':-10};
test('a 26% holding down 10% loses 2.6% of total including cash, not of invested assets',()=>{
  const value=valueHoldings(parsed(),shock,false);
  expect(value).toMatchObject({cashWeight:8,total:100000,impact:-2.6,delta:-2600,top:92});
  expect(value.rows.find(r=>r.symbol==='600519.SH')).toMatchObject({weight:26,impact:-2.6});
  expect(valueHoldings(parsed(),{...shock,'300750.SZ':5},true).impact).toBe(0.7);
});
test('strict headers, currencies, time and instruments, distinguish missing from invalid prices',()=>{
  for(const invalid of [a.replace('600519','600519.SZ'),a.replace('600519','600519.SH!'),a.replace('260','1e9'),
    a.replace('100','-100'),a.replace('100','0'),a.replace('CNY','USD'),a.replace('11-02','02-30'),
    a.replace('2026','2027'),a.replace('260','"260')]) expect(()=>parseHoldings(header+invalid,now)).toThrow();
  expect(()=>parseHoldings(csv.replace('快照价','成本价'),now)).toThrow();
  expect(()=>parseHoldings(csv.replace('11-02','10-30'),now)).toThrow();
  const missing=parseHoldings(csv.replace(',100,',',,'),now).snapshot;
  const result=valueHoldings(missing,shock,false);
  expect(result.issue).toBe('missingPrice');
  expect(result.impact).toBeUndefined();expect(result.total).toBeUndefined();
  expect(result.rows.every(r=>r.weight===undefined)).toBe(true);
});
test('quotes must wrap a whole field, legal quoting keeps the same quantity, name and valuation',()=>{
  const tsv=(text:string)=>text.replaceAll(',','\t');
  for(const [from,to] of [['260','2"6"0'],['260','"2"60'],['260','26"0"'],['260','"2"6"0"'],['100','1"00"'],
    ['98','9"8"'],['CNY','C"NY"'],['600519','600"519"'],['贵州茅台','贵州"茅台"'],['贵州茅台','"贵州"茅台']]) {
    expect(()=>parseHoldings(header+a.replace(from,to),now)).toThrow('invalid');
    expect(()=>parseHoldings(tsv(header+a.replace(from,to)),now)).toThrow('invalid');
  }
  expect(()=>parseHoldings(header.replace('持仓数量','持仓"数量"')+a,now)).toThrow('invalid');
  expect(()=>parseHoldings([header+a,b.replace('660','6"6"0'),cash].join('\n'),now)).toThrow('invalid');
  for(const [quantity,total] of [['"260"',26000],[' "260" ',26000],['"1,000"',100000]] as const) {
    const {snapshot}=parseHoldings(header+a.replace('260',quantity),now);
    expect(snapshot.lots[0].quantity).toBe(total/100);
    expect(valueHoldings(snapshot,{},false).total).toBe(total);
  }
  const named=header.replace('证券名称','"证券名称"')+a.replace('贵州茅台','"贵州 ""茅台"", A"').replace('260','"260"');
  expect(valueHoldings(parseHoldings(named,now).snapshot,{},false)).toMatchObject({total:26000,rows:[{name:'贵州 "茅台", A',quantity:260}]});
  const quoted=tsv(header+a).split('\n').map(row=>row.split('\t').map(cell=>`"${cell}"`).join('\t')).join('\n');
  expect(parseHoldings(quoted,now).snapshot).toEqual(parseHoldings(header+a,now).snapshot);
});
test('foreign snapshot converts each position and cash at the explicit rate and never assumes a missing rate',()=>{
  const text=header+'00700.HK,HK,10,100,HKD,0.9,2026-11-02T15:00,\nCASH,,100,,CNY,1,2026-11-02T15:00,';
  const snapshot=parseHoldings(text,now).snapshot;
  expect(valueHoldings(snapshot,{'00700.HK':-10},false)).toMatchObject({total:1000,impact:-9,cashWeight:10});
  expect(valueHoldings(parseHoldings(text.replace('0.9',''),now).snapshot,{},true).issue).toBe('missingFx');
  expect(()=>parseHoldings(text+'\nCASH,,100,,HKD,0.8,2026-11-02T15:00,',now)).toThrow();
  expect(valueHoldings(parseHoldings(header+cash,now).snapshot,{},true).cashWeight).toBe(100);
});
test('detect exact duplicates, conflict and row-order independent repeat import',()=>{
  const p=parseHoldings(csv+'\n'+a,now);
  expect(p.duplicates).toBe(1);
  expect(p.snapshot).toEqual(parseHoldings(header+[cash,b,a].join('\n'),now).snapshot);
  expect(()=>parseHoldings(csv+'\n'+a.replace('260','262'),now)).toThrow();
});
const broker:PortfolioSnapshot={accounts:[],baseCurrency:'CNY',totalAssets:100000,cash:74000,fetchedAt:now,
  holdings:[{symbol:'600519.SH',name:'private',quantity:260,currency:'CNY',marketPrice:100}]};
test('account totals must reconcile, unknown FX blocks, hidden output omits fields and arbitrary names',()=>{
  const v=valueHoldings(accountHoldings(broker),shock,true);
  expect(v.impact).toBe(-2.6);
  expect(JSON.stringify(v)).not.toMatch(/74000|100000|2600|private|quantity|marketPrice|total|delta/);
  expect(valueHoldings(accountHoldings({...broker,totalAssets:200000}),{},true).issue).toBe('unbalanced');
  expect(valueHoldings(accountHoldings({...broker,cash:undefined}),{},true).issue).toBe('missingCash');
});
function setup(){
  let stored='',reads=0,requests=0,clock=now;
  let price:Partial<Quote>={};
  const book=new HoldingsBook({
    load:async()=>stored || undefined, persist:async value=>{stored=value;},now:()=>clock,
    readAccount:async()=>{reads++;return broker;},
    quote:async symbol=>{requests++;return {symbol,lastPrice:100,prevClose:95,timestamp:now/1000-3600,...price} as Quote;},
  });
  return {book,stored:()=>stored,reads:()=>reads,requests:()=>requests,
    change:(v:Partial<Quote>)=>price=v,advance:()=>clock+=86400000};
}
test('preview/cancel/duplicate are side-effect free, confirmation and undo preserve the previous snapshot',async()=>{
  const s=setup(), run=s.book.run.bind(s.book);
  const preview=await run({action:'pick'},async()=>csv);
  expect(preview.hidden).toBe(true);expect(preview.preview).toBeDefined();
  expect(preview.fields).toContain('quantity');
  expect(JSON.stringify(preview)).not.toMatch(/8000|100000|"quantity":|贵州茅台/);
  await run({action:'cancel'});expect(s.stored()).toBe('');
  await expect(run({action:'confirm'})).rejects.toThrow();
  await run({action:'pick'},async()=>csv);
  expect((await run({action:'confirm'})).current?.cashWeight).toBe(8);
  const initial=s.stored();
  expect((await run({action:'pick'},async()=>csv)).notice).toBe('duplicate');
  expect(s.stored()).toBe(initial);
  await run({action:'pick'},async()=>csv.replace('260','520'));await run({action:'confirm'});
  expect((await run({action:'undo'})).current?.cashWeight).toBe(8);
  expect(s.reads()).toBe(0);expect(s.requests()).toBe(0);
  await run({action:'account'});expect(s.reads()).toBe(1);expect(s.stored()).not.toContain('private');
  for(const action of ['order','trade','write','sync'])await expect(run({action})).rejects.toThrow();
  await expect(run({action:'shock',symbol:'600519.SH',value:-101})).rejects.toThrow();
  await expect(run({action:'shock',symbol:'600519.SH',value:5,quantity:21})).rejects.toThrow();
});
test('a misplaced quote is reported without a preview and leaves the saved holdings unchanged',async()=>{
  const s=setup(), run=s.book.run.bind(s.book);
  await run({action:'pick'},async()=>csv);
  const {current}=await run({action:'confirm'}), saved=s.stored();
  for(const text of [csv.replace('260','2"6"0'),csv.replace('100','1"00"')]) {
    const view=await run({action:'pick'},async()=>text);
    expect(view.notice).toBe('invalid');expect(view.preview).toBeUndefined();
    expect(view.current).toEqual(current);expect(s.stored()).toBe(saved);
    await expect(run({action:'confirm'})).rejects.toThrow('No preview');
  }
});
test('quote revaluation checks timestamp and identifier, cannot silently fall back or use stale data',async()=>{
  const s=setup(), run=s.book.run.bind(s.book);
  await run({action:'pick'},async()=>csv);await run({action:'confirm'});
  expect((await run({action:'refresh'})).current?.issue).toBeUndefined();
  expect(s.requests()).toBe(2);
  s.change({timestampUnverified:true});
  expect((await run({action:'refresh'})).current?.issue).toBe('stale');
  s.change({symbol:'000001.SZ'});
  expect((await run({action:'refresh'})).current?.issue).toBe('missingPrice');
  s.change({});await run({action:'refresh'});s.advance();
  expect((await run({action:'read'})).current?.issue).toBe('stale');
  expect((await run({action:'snapshot'})).current?.cashWeight).toBe(8);
});
test('the documented A-share sample previews at snapshot prices, never at cost, and cancel saves nothing',async()=>{
  const bytes=readFileSync(join(import.meta.dir,'../../../../docs/samples/a-share-holdings-sample.csv'));
  const sample=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  const {snapshot,duplicates}=parseHoldings(sample,now);
  expect(duplicates).toBe(0);
  const value=valueHoldings(snapshot,{},false);
  expect(value).toMatchObject({at:'2026-11-02T15:00',total:186000,cashWeight:0,impliedZeroCash:true});
  expect(value.issue).toBeUndefined();
  expect(value.rows).toMatchObject([
    {symbol:'600519.SH',name:'贵州茅台',currency:'CNY',quantity:100,price:1480,value:148000},
    {symbol:'300750.SZ',name:'宁德时代',currency:'CNY',quantity:200,price:190,value:38000},
  ]);
  expect(parseCsv(sample)).toMatchObject([
    {symbol:'600519.SH',quantity:100,costPrice:1450,currency:'CNY',issues:[]},
    {symbol:'300750.SZ',quantity:200,costPrice:180.5,currency:'CNY',issues:[]},
  ]);
  const s=setup(), run=s.book.run.bind(s.book);
  await run({action:'privacy',hidden:false});
  expect((await run({action:'pick'},async()=>sample)).preview?.total).toBe(186000);
  expect((await run({action:'cancel'})).preview).toBeUndefined();
  expect(s.stored()).toBe('');expect(s.reads()).toBe(0);expect(s.requests()).toBe(0);
});
