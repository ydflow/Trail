import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { installHappyDom } from '../../test/setupHappyDom';
import { Input } from './Input';

let restoreDom: (() => void) | undefined;
beforeAll(() => { restoreDom = installHappyDom().restore; });
afterAll(() => { restoreDom?.(); });

describe('Input label association', () => {
  it('associates explicit and auto-generated ids uniquely with their labels', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <div>
          <Input id="price" label="Target Price" />
          <Input label="Minimum Weight" />
          <Input label="Maximum Weight" />
        </div>,
      );
    });
    const labels = Array.from(container.querySelectorAll('label'));
    const inputs = Array.from(container.querySelectorAll('input'));
    expect(labels.length).toBe(3);
    expect(labels[0]!.getAttribute('for')).toBe('price');
    expect(inputs[0]!.id).toBe('price');
    expect(labels[1]!.getAttribute('for')).toBeTruthy();
    expect(labels[1]!.getAttribute('for')).toBe(inputs[1]!.id);
    expect(labels[2]!.getAttribute('for')).toBe(inputs[2]!.id);
    expect(inputs[1]!.id).not.toBe(inputs[2]!.id);
    act(() => { root.unmount(); });
    container.remove();
  });
});
