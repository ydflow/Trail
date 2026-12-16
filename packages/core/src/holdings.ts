export type HoldingCommand =
  | {action:'read'|'pick'|'confirm'|'cancel'|'undo'|'account'|'manual'|'refresh'|'snapshot'|'reset'}
  | {action:'privacy'; hidden:boolean}
  | {action:'shock'; symbol:string; value:number};

export type ValuationIssue = 'missingPrice'|'missingFx'|'missingCash'|'stale'|'unbalanced'|'unsupported'|'mixedTime';
export interface HoldingLine {
  symbol:string;
  currency:string;
  fx?:number;
  issue?:ValuationIssue;
  change?:number;
  weight?:number;
  shock:number;
  impact?:number;
  // Excluded from private responses, including nested preview data.
  name?:string;
  quantity?:number;
  price?:number;
  value?:number;
}
export interface HoldingValuation {
  at:string;
  source:'account'|'manual'|'quotes';
  fetchedOnly?:boolean;
  issue?:ValuationIssue;
  rows:HoldingLine[];
  cashWeight?:number;
  top?:number;
  impact?:number;
  total?:number;
  delta?:number;
  impliedZeroCash?:boolean;
}
export interface HoldingView {
  current?:HoldingValuation;
  preview?:HoldingValuation;
  hidden:boolean;
  undo:boolean;
  manual:boolean;
  duplicates?:number;
  fields?:string[];
  notice?:'duplicate'|'invalid'|'conflict'|'unavailable'|'saved'|'undone'|'storage'|'limit'|'unsupported';
}
