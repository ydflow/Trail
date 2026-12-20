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

describe('Input error association', () => {
  it('links each error text to its own input, marks it invalid, and keeps caller help text', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <div>
          <span id="price-help">Use digits only</span>
          <Input id="price" label="Price" aria-describedby="price-help" error="Enter a valid price" />
          <Input id="qty" label="Quantity" error="Enter a whole number" />
        </div>,
      );
    });
    const inputs = Array.from(container.querySelectorAll('input'));
    const priceInput = inputs[0]!;
    const qtyInput = inputs[1]!;
    const priceError = Array.from(container.querySelectorAll('span')).find(
      (el) => el.textContent === 'Enter a valid price',
    )!;
    const qtyError = Array.from(container.querySelectorAll('span')).find(
      (el) => el.textContent === 'Enter a whole number',
    )!;
    expect(priceError.id).toBeTruthy();
    expect(qtyError.id).toBeTruthy();
    expect(priceInput.getAttribute('aria-invalid')).toBe('true');
    expect(qtyInput.getAttribute('aria-invalid')).toBe('true');
    expect(priceInput.getAttribute('aria-describedby')).toBe(`price-help ${priceError.id}`);
    expect(qtyInput.getAttribute('aria-describedby')).toBe(qtyError.id);

    // Clearing the error on the first input removes only its own error association.
    act(() => {
      root.render(
        <div>
          <span id="price-help">Use digits only</span>
          <Input id="price" label="Price" aria-describedby="price-help" />
          <Input id="qty" label="Quantity" error="Enter a whole number" />
        </div>,
      );
    });
    const after = Array.from(container.querySelectorAll('input'));
    expect(after[0]!.hasAttribute('aria-invalid')).toBe(false);
    expect(after[0]!.getAttribute('aria-describedby')).toBe('price-help');
    expect(after[0]!.getAttribute('id')).toBe('price');
    expect(container.querySelector('label[for="price"]')!.textContent).toBe('Price');
    expect(after[1]!.getAttribute('aria-describedby')).toBe(qtyError.id);

    act(() => { root.unmount(); });
    container.remove();
  });
});
