/** Local PDF coordinates are normalized to the rotated page, top-left origin. */
export interface FilingBounds { x: number; y: number; width: number; height: number }
export interface FilingPage {
  page: number;
  printedPage?: number;
  width: number;
  height: number;
  status: 'text' | 'needs_review' | 'unreadable';
}
export interface FilingSegment {
  id: string;
  page: number;
  printedPage?: number;
  paragraph: number;
  kind: 'paragraph' | 'cell';
  text: string;
  unit?: string;
  table?: number;
  row?: number;
  column?: number;
  bounds: FilingBounds;
  manual?: boolean;
}
export interface FilingParseResult {
  pages: FilingPage[];
  segments: FilingSegment[];
  warnings: string[];
}

/** References grant local access only. Never transmit PDFs or paths. Sharing candidate
 * excerpts with a decision service requires separate native approval for that search. */
export interface FilingReference { documentId: string; segmentId: string }
export interface FilingMetadata {
  symbol: string;
  /** Period end, YYYY-MM-DD. Non-periodic notices can omit a reporting period. */
  period?: string;
  /** Shanghai time YYYY-MM-DD or YYYY-MM-DDTHH:mm. Date-only is not midnight. */
  published: string;
}
export interface FilingDocument extends FilingMetadata {
  id: string;
  name: string;
  hash: string;
  bytes: number;
  importedAt: number;
  pageCount: number;
  segmentCount: number;
  warnings: string[];
  source: 'local' | 'tushare';
  access: 'local-only';
  previousId?: string;
  announcementId?: string;
}
export interface FilingTicket { ticket: string; name: string; bytes: number }
export interface FilingJob {
  id: string;
  symbol: string;
  name: string;
  state: 'queued' | 'parsing' | 'ready' | 'duplicate' | 'failed' | 'cancelled';
  page: number;
  total: number;
  documentId?: string;
  error?: string;
}
export interface FilingScope { symbol: string; cutoffMs?: number }
export type FilingCommand =
  | { action: 'pick' }
  | { action: 'release'; tickets: string[] }
  | ({ action: 'import'; ticket: string; period: string } & FilingMetadata)
  | ({ action: 'list' } & FilingScope)
  | { action: 'retry' | 'cancel'; jobId: string }
  | ({ action: 'open'; documentId: string; page?: number; segmentId?: string; includeBytes?: boolean } & FilingScope)
  | ({ action: 'correct'; documentId: string; page: number; text: string; bounds: FilingBounds;
       printedPage?: number; unit?: string } & FilingScope)
  | { action: 'delete'; symbol: string; documentId: string };
export interface FilingResponse {
  tickets?: FilingTicket[];
  documents?: FilingDocument[];
  unreadableEntries?: number;
  jobs?: FilingJob[];
  job?: FilingJob;
  document?: FilingDocument;
  pages?: FilingPage[];
  /** Segments for the requested page only. */
  segments?: FilingSegment[];
  page?: number;
  bytes?: Uint8Array;
}
