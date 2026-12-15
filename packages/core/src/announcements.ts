export type AnnouncementSource = 'tushare';
export type AnnouncementCommand =
  | { action: 'status' | 'refresh' | 'revoke'; symbol: string }
  | { action: 'enable'; symbol: string; source: AnnouncementSource; from: string; through?: string; consent: true; allowHostedPdf: boolean };

export interface AnnouncementItem {
  id: string;
  title: string;
  published: string;
  source: AnnouncementSource;
  state: 'ready' | 'unsupported' | 'deleted' | 'failed' | 'pending' | 'link_only';
  documentId?: string;
  previousId?: string;
  error?: string;
}

export interface AnnouncementStatus {
  symbol: string;
  connections: Record<AnnouncementSource, 'ready' | 'disabled' | 'missing'>;
  enabled: boolean;
  enabledSymbols?: string[];
  source?: AnnouncementSource;
  from?: string;
  allowHostedPdf?: boolean;
  through?: string;
  state: 'off' | 'syncing' | 'idle' | 'error';
  lastSuccess?: number;
  nextRun?: number;
  error?: string;
  items: AnnouncementItem[];
  added: number;
  duplicates: number;
}
