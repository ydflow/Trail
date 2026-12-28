import { describe, it, expect } from 'bun:test';
import {
  assertKeyParity,
  checkKeyParity,
  flattenLocale,
  interpolationVars,
  resources,
} from './resources.ts';

describe('translation resources (spec §7–9, §81–82)', () => {
  it('registers exactly the two supported locales', () => {
    expect(Object.keys(resources).sort()).toEqual(['en-US', 'zh-CN']);
    expect(Object.keys(resources['en-US']).sort()).toEqual(Object.keys(resources['zh-CN']).sort());
  });

  it('uses mainland listings for search, symbol errors and portfolio examples in both languages', () => {
    for (const locale of ['en-US', 'zh-CN'] as const) {
      const flat = flattenLocale(locale);
      for (const key of [
        'navigation.invalidSymbol', 'alerts.form.symbolInvalid', 'research.symbolEntry.invalid',
        'portfolio.import.pastePlaceholder',
      ]) {
        expect(flat[key]).toContain('600519.SH');
        expect(flat[key]).toContain('300750.SZ');
      }
      for (const key of [
        'compare.symbolPlaceholder', 'research.symbolEntry.placeholder', 'research.workspace.searchPlaceholder',
        'today.searchPlaceholder', 'portfolio.import.errorPasteEmpty', 'navigation.paletteSearchPlaceholder',
      ]) expect(flat[key]).toMatch(/\b\d{6}\.(SH|SZ)\b/);
    }
  });

  it('flattens nested groups into dotted keys', () => {
    const flat = flattenLocale('en-US');
    expect(flat['settings.language']).toBe('Language');
    expect(flat['settings.sections.application']).toBe('Application');
  });

  it('has 100% key parity between locales', () => {
    const issues = checkKeyParity();
    expect(issues).toEqual([]);
    for (const [ns, table] of Object.entries(resources['en-US'])) {
      for (const key of Object.keys(table)) {
        expect(resources['zh-CN'][ns]).toHaveProperty(key);
      }
    }
  });

  for (const locale of ['zh-CN', 'en-US'] as const) {
    it(`reports a missing ${locale} key exactly once`, () => {
      const nav = resources[locale].navigation as Record<string, string>;
      const before = nav.today;
      delete nav.today;
      try {
        expect(checkKeyParity()).toEqual([
          { type: 'missing', locale, key: 'navigation.today' },
        ]);
        expect(() => assertKeyParity()).toThrow(/I18N_KEY_PARITY: 1 issue/);
      } finally {
        nav.today = before;
      }
      expect(checkKeyParity()).toEqual([]);
      expect(() => assertKeyParity()).not.toThrow();
    });
  }

  it('detects interpolation variable mismatches across locales', () => {
    const enFlat = flattenLocale('en-US');
    const zhFlat = flattenLocale('zh-CN');
    for (const key of Object.keys(enFlat)) {
      const enVars = interpolationVars(enFlat[key] as string);
      const zhVars = interpolationVars(zhFlat[key] as string);
      if (enVars.length || zhVars.length) {
        // Set semantics: translated word order differs by language, so compare
        // placeholder names (not position).
        expect([...zhVars].sort()).toEqual([...enVars].sort());
      }
    }
  });

  it('reports type-mismatch when a leaf key is an array in one locale and a string in the other', () => {
    const zhSuggestions = (resources['zh-CN'].agent as Record<string, Record<string, unknown>>).suggestions;
    const before = zhSuggestions.research;
    zhSuggestions.research = '一个示例问题';
    try {
      const mismatches = checkKeyParity().filter(
        (issue) => issue.type === 'type-mismatch' && issue.key === 'agent.suggestions.research',
      );
      expect(mismatches.length).toBeGreaterThan(0);
      expect(mismatches[0]?.detail).toMatch(/array vs string|string vs array/);
    } finally {
      zhSuggestions.research = before;
    }
  });
});
