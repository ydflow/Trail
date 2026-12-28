import { Decimal } from 'decimal.js';
import { z } from 'zod';
import { isMainlandStockSymbol, shanghaiTime, type HoldingLine, type HoldingValuation,
  type PortfolioSnapshot, type ValuationIssue } from '@finagent/core';
import { HEADER_ALIASES, splitCsvLine, splitCsvRows } from './parsers.ts';

// Raw monetary fields stay in the main process. Prices are explicit marks, never cost.
export interface Lot {
  symbol:string; currency:string; quantity:number; name?:string;
  price?:number; prev?:number; fx?:number; issue?:ValuationIssue;
}
export interface HoldingSnapshot {
  source:HoldingValuation['source']; at:string; lots:Lot[]; expected?:number;
  fetchedOnly?:boolean; issue?:ValuationIssue; impliedZeroCash?:boolean;
}

const columns={
  symbol:HEADER_ALIASES.symbol, name:HEADER_ALIASES.name, quantity:[...HEADER_ALIASES.quantity,'余额'],
  currency:HEADER_ALIASES.currency, price:['快照价','市价','现价','收盘价','marketprice','price','close'],
  prev:['昨收','前收盘价','prevclose'],fx:['汇率','对人民币汇率','fx','rate'],
  at:['基准时间','快照时间','估值时间','asof','time','date','日期'],
};
const clean=(s:string)=>s.toLowerCase().replace(/[ _-]/g,'');
function invalid(code='invalid'):never { throw new Error(code); }
const amount=(v:string)=>{
  if(!v) return;
  if(!/^(?:\d{1,12}|\d{1,3}(?:,\d{3}){1,3})(?:\.\d{1,8})?$/.test(v)) invalid();
  return Number(v.replace(/,/g,''));
};
function quoting(separator:string) {
  const space=`[^\\S${separator}]*`;
  const cell=`(?:[^"${separator}]*|${space}"[^"]*(?:""[^"]*)*"${space})`;
  return new RegExp(`^${cell}(?:${separator}${cell})*$`);
}
function instrument(raw:string) {
  const symbol=raw.toUpperCase();
  if (symbol==='现金'||symbol==='CASH') return 'CASH';
  if (/^(60|68)\d{4}$/.test(symbol)) return symbol+'.SH';
  if (/^(00|30)\d{4}$/.test(symbol)) return symbol+'.SZ';
  if (isMainlandStockSymbol(symbol)||/^([0-9]{5}\.HK|[A-Z][A-Z0-9]{0,7}\.(US|SG))$/.test(symbol)) return symbol;
  return invalid();
}
const currencies:Record<string,string>={SH:'CNY',SZ:'CNY',HK:'HKD',US:'USD',SG:'SGD'};

export function parseHoldings(text:string,now:number) {
  if (text.length>524288 || text.includes('\u0000') || text.includes('�')) invalid();
  const [head,...rows]=splitCsvRows(text.replace(/^\uFEFF/,'')).filter(r=>r.trim());
  const separator=head?.includes('\t')?'\t':',', quoted=quoting(separator);
  if(head && !quoted.test(head)) invalid();
  if(!head || !rows.length || rows.length>500) invalid('limit');
  const header=splitCsvLine(head,separator).map(clean);
  const mapping=new Map<string,number>();
  header.forEach((cell,i)=>{
    const field=Object.entries(columns).find(([,values])=>values.some(v=>clean(v)===cell))?.[0];
    if(field) {
      if(mapping.has(field)) invalid();
      mapping.set(field,i);
    }
  });
  for(const field of ['symbol','quantity','at','price','currency']) if(!mapping.has(field)) invalid();
  const lots=new Map<string,Lot>(), rates=new Map<string,number>();
  let duplicates=0, at='';
  for(const row of rows) {
    if(!quoted.test(row)) invalid();
    const cells=splitCsvLine(row,separator);
    if(cells.length!==header.length) invalid();
    const get=(field:keyof typeof columns)=>cells[mapping.get(field)??-1]?.trim()??'';
    const stamp=get('at').replace(' ','T');
    if(!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(stamp) || !z.string().date().safeParse(stamp.slice(0,10)).success ||
      (at && stamp!==at)) invalid();
    const ts=Date.parse(stamp+(stamp.length===10?'T00:00':'')+':00+08:00');
    if(!Number.isFinite(ts)||ts>now||!shanghaiTime(ts/1000).startsWith(stamp)) invalid();
    at=stamp;
    const symbol=instrument(get('symbol')), cash=symbol==='CASH';
    const currency=get('currency').toUpperCase();
    if(!Object.values(currencies).includes(currency) || (!cash && currencies[symbol.split('.')[1]]!==currency)) invalid();
    const quantity=amount(get('quantity')), fx=amount(get('fx'))??(currency==='CNY'?1:undefined);
    const price=amount(get('price')), prev=amount(get('prev'));
    if(quantity==null || (!cash && quantity<=0) || (cash && price!=null && price!==1) ||
      price===0 || prev===0 || fx===0 || (currency==='CNY'&&fx!==1)) invalid();
    if(fx!=null){
      if (rates.has(currency)&&rates.get(currency)!==fx) invalid('conflict');
      rates.set(currency,fx);
    }
    const key=cash?'cash:'+currency:symbol;
    const lot:Lot={symbol,currency,quantity,price:cash?1:price,prev,fx,name:get('name').slice(0,48)};
    if(lots.has(key)){
      if(JSON.stringify(lots.get(key))!==JSON.stringify(lot)) invalid('conflict');
      duplicates++; continue;
    }
    lots.set(key,lot);
  }
  if(lots.size>100) invalid('limit');
  const sorted=[...lots.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([,v])=>v);
  const snapshot:HoldingSnapshot={source:'manual',at,lots:sorted,impliedZeroCash:!sorted.some(r=>r.symbol==='CASH')};
  return {snapshot,duplicates,fields:[...mapping.keys()]};
}

export function accountHoldings(input:PortfolioSnapshot):HoldingSnapshot {
  const {cash,baseCurrency,marketTime,fetchedAt,totalAssets,holdings}=input;
  const result:HoldingSnapshot={source:'account',at:shanghaiTime((marketTime??fetchedAt)/1000),
    fetchedOnly:marketTime==null,expected:totalAssets,lots:[]};
  if (!result.at || baseCurrency!=='CNY' || holdings.length>100) result.issue='unsupported';
  if (totalAssets==null || !Number.isFinite(totalAssets)) result.issue='unbalanced';
  if (cash==null || !Number.isFinite(cash) || cash<0) result.issue='missingCash';
  else result.lots.push({symbol:'CASH',quantity:cash,currency:baseCurrency??'',price:1,fx:1});
  for(const h of holdings){
    const symbol=instrument(h.symbol);
    if(symbol==='CASH'||result.lots.some(r=>r.symbol===symbol)||!h.quantity||!Number.isFinite(h.quantity)||h.quantity<0) invalid();
    if(h.currency!==currencies[symbol.split('.')[1]]) result.issue='unsupported';
    result.lots.push({symbol,name:h.name,currency:h.currency??'',quantity:h.quantity,
      price:h.marketPrice,prev:h.prevClose,fx:h.currency==='CNY'?1:undefined});
  }
  return result;
}

export function valueHoldings(snapshot:HoldingSnapshot, shocks:Record<string,number>, hidden:boolean):HoldingValuation {
  const result:HoldingValuation={source:snapshot.source,at:snapshot.at,rows:[],
    fetchedOnly:snapshot.fetchedOnly,impliedZeroCash:snapshot.impliedZeroCash,issue:snapshot.issue};
  const amounts:Decimal[]=[];
  for (const lot of snapshot.lots) {
    const {symbol,currency,fx,price,quantity,prev}=lot;
    const issue=lot.issue ?? (!fx || fx<0 || !Number.isFinite(fx) ? 'missingFx' :
      !price || price<0 || !Number.isFinite(price) ? 'missingPrice' : undefined);
    const mark=issue ? undefined : new Decimal(quantity).mul(price!).mul(fx!);
    if(mark && !Number.isFinite(mark.toNumber())) invalid();
    const line:HoldingLine={symbol,currency,fx,issue,shock:symbol==='CASH'?0:shocks[symbol]??0,
      ...(!hidden && {name:lot.name,quantity,price,value:mark?.toNumber()})};
    if(!issue && prev && prev>0 && Number.isFinite(prev)) line.change=new Decimal(price!).div(prev).minus(1).mul(100).toNumber();
    result.issue??=issue;
    result.rows.push(line);
    if(mark) amounts.push(mark);
  }
  if(result.issue) return result;
  const total=amounts.reduce((s,v)=>s.plus(v),new Decimal(0));
  if(!total.isPositive() || total.isZero() || !Number.isFinite(total.toNumber()) ||
    (snapshot.expected!=null && total.minus(snapshot.expected).abs().gt('0.01'))) return {...result,issue:'unbalanced'};
  let cash=new Decimal(0),delta=new Decimal(0);
  result.rows.forEach((line,i)=>{
    const move=amounts[i].mul(line.shock).div(100);
    line.weight=amounts[i].mul(100).div(total).toNumber();
    line.impact=move.mul(100).div(total).toNumber();
    if(line.symbol==='CASH') cash=cash.plus(amounts[i]);
    delta=delta.plus(move);
  });
  result.rows.sort((a,b)=>b.weight!-a.weight!);
  result.top=result.rows.filter(r=>r.symbol!=='CASH').slice(0,3).reduce((v,r)=>v+r.weight!,0);
  result.cashWeight=cash.mul(100).div(total).toNumber();
  result.impact=delta.mul(100).div(total).toNumber();
  if(!hidden){result.total=total.toNumber();result.delta=delta.toNumber();}
  return result;
}
