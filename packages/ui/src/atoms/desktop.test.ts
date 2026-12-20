import { describe, expect, it } from 'bun:test';
import { createStore } from 'jotai';
import {
  activeSymbolAtom, activeViewAtom, agentPanelVisibleAtom, desktopEnabledAtom, desktopPageAtom,
  navSectionAtom, selectDesktopSymbolAtom, selectedPositionAtom, workspaceContextAtom,
} from './workspaceAtoms';
import { activeSessionIdAtom, sessionDraftAtomFamily } from './sessionAtoms';
import { pendingResearchStrategyAtom, researchOriginAtom } from './discoverAtoms';
import { compareSymbolsAtom } from './compareAtoms';
import { researchRunsAtom } from './researchAtoms';

describe('desktop opt-in', () => {
  it('keeps classic navigation and panel preference while sharing the session and draft', () => {
    const store = createStore();
    expect(store.get(desktopEnabledAtom)).toBe(false);
    store.set(navSectionAtom, 'settings');
    store.set(agentPanelVisibleAtom, false);
    store.set(activeSessionIdAtom, 'one');
    store.set(sessionDraftAtomFamily('one'), 'pending');
    store.set(desktopEnabledAtom, true);
    expect(store.get(desktopPageAtom)).toBe('desk');
    expect(store.get(agentPanelVisibleAtom)).toBe(true);
    store.set(desktopPageAtom, 'graph');
    store.set(navSectionAtom, 'portfolio');
    expect(store.get(desktopPageAtom)).toBe('portfolio');
    store.set(desktopEnabledAtom, false);
    expect(store.get(navSectionAtom)).toBe('settings');
    expect(store.get(agentPanelVisibleAtom)).toBe(false);
    expect(store.get(activeSessionIdAtom)).toBe('one');
    expect(store.get(sessionDraftAtomFamily('one'))).toBe('pending');
  });

  it('does not attach previous comparison or position to another security', () => {
    const store = createStore();
    store.set(desktopEnabledAtom, true);
    store.set(selectedPositionAtom, 'AAPL.US');
    store.set(activeViewAtom, 'chart');
    store.set(activeSymbolAtom, 'AAPL.US');
    store.set(compareSymbolsAtom, ['NVDA.US', 'TSLA.US']);
    store.set(navSectionAtom, 'compare');
    expect(store.get(workspaceContextAtom)).toEqual({ comparisonSymbols: ['NVDA.US', 'TSLA.US'] });
    store.set(selectDesktopSymbolAtom, '600519.SH');
    expect(store.get(workspaceContextAtom)).toEqual({ activeSymbol: '600519.SH', activeView: 'overview' });
    store.set(activeSymbolAtom, null);
    expect(store.get(workspaceContextAtom).activeSymbol).toBeUndefined();
  });
  it('routes from the desktop without carrying a discovery recommendation or a portfolio back-link', () => {
    const store = createStore();
    store.set(desktopEnabledAtom, true);
    store.set(pendingResearchStrategyAtom, 'technical');
    store.set(researchOriginAtom, { from: 'portfolio', label: 'AAPL.US' });
    store.set(selectDesktopSymbolAtom, '600519.SH', 'research');
    expect(store.get(navSectionAtom)).toBe('research');
    expect(store.get(researchOriginAtom)).toBeNull();
    expect(store.get(pendingResearchStrategyAtom)).toBeNull();
    store.set(desktopPageAtom, 'lab');
    expect(store.get(navSectionAtom)).toBe('evaluation');
    store.set(navSectionAtom, 'settings');
    expect(store.get(desktopPageAtom)).toBe('settings');
  });
});

it('attaches the progress task on ordinary entry, but never over a pinned version', () => {
  const store = createStore();
  const symbol = '600519.SH';
  const run = { symbol, startedAt: 5, plannedCapabilities: [], completedCapabilities: [], failedCapabilities: [] };
  store.set(desktopEnabledAtom, true);
  store.set(selectDesktopSymbolAtom, symbol, 'research');
  store.set(researchRunsAtom, [
    { ...run, id: 'other', symbol: '300750.SZ', status: 'fetching' },
    { ...run, id: 'cancelled', status: 'cancelled' },
    { ...run, id: 'current', status: 'fetching' },
  ]);
  expect(store.get(workspaceContextAtom)).toEqual({ activeSymbol: symbol, research: { runId: 'current' } });
  store.set(selectDesktopSymbolAtom, symbol, 'research', 'B');
  expect(store.get(workspaceContextAtom).research).toBeUndefined();
  store.set(selectDesktopSymbolAtom, symbol, 'research');
  store.set(researchRunsAtom, runs => runs.filter(item => item.id !== 'current'));
  expect(store.get(workspaceContextAtom).research).toBeUndefined();
});

it('tracks the exact report reference and detaches it without navigating away', async () => {
  const { researchDetailAtom, detachResearchAtom, selectedReportAtom } = await import('./workspaceAtoms');
  const { researchReportAtom } = await import('./researchAtoms');
  const store = createStore();
  const symbol = '600519.SH';
  store.set(desktopEnabledAtom, true);
  store.set(selectDesktopSymbolAtom, symbol, 'research', 'B');
  store.set(researchReportAtom, {
    id: 'B', symbol, summary: 'Source B', generatedAt: 2, runStatus: 'completed', confidence: .5,
    stance: 'neutral', bullCase: [], bearCase: [], catalysts: [], risks: [], capabilityRuns: [],
    sections: [{ key: 'profile', title: 'Profile', verdict: 'neutral', summary: 'Data', evidence: [
      { runId: 'cap-b', capabilityId: 'company.profile', claim: 'Source B', fetchedAt: 1 },
    ] }],
  });
  store.set(researchRunsAtom, [{
    id: 'running', symbol, startedAt: 4, status: 'synthesizing',
    plannedCapabilities: [], completedCapabilities: [], failedCapabilities: [],
  }]);
  expect(store.get(workspaceContextAtom).research).toEqual({ reportId: 'B' });
  store.set(researchDetailAtom, { reportId: 'B', evidenceIndex: 0 });
  expect(store.get(workspaceContextAtom).research).toEqual({ reportId: 'B', evidenceIndex: 0, evidenceRunId: 'cap-b' });
  store.set(detachResearchAtom, true);
  expect(store.get(workspaceContextAtom)).toEqual({});
  expect(store.get(activeSymbolAtom)).toBe(symbol);
  expect(store.get(selectedReportAtom)?.reportId).toBe('B');
  store.set(researchDetailAtom, { reportId: 'B', previousReportId: 'A' });
  expect(store.get(workspaceContextAtom).research).toEqual({ reportId: 'B', previousReportId: 'A' });
  store.set(selectedReportAtom, { symbol, reportId: 'C' });
  expect(store.get(workspaceContextAtom).research).toBeUndefined();
  store.set(selectDesktopSymbolAtom, '300750.SZ', 'research');
  expect(store.get(workspaceContextAtom)).toEqual({ activeSymbol: '300750.SZ', activeView: 'overview' });
});
