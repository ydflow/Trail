import { expect, it } from 'bun:test';
import { installHappyDom } from '../../test/setupHappyDom';
import { reserveTurnHeights } from './conversationLayout';

it('keeps the current conversation layout when a previous dialog cleanup runs after a drag starts', () => {
  const dom = installHappyDom();
  try {
    const body = document.createElement('div');
    body.innerHTML = '<div class="trail-message-list"><div class="trail-chat-turn"></div><div class="trail-chat-turn"></div></div>';
    const [first, second] = Array.from(body.querySelectorAll<HTMLElement>('.trail-chat-turn'));
    first.getBoundingClientRect = () => new window.DOMRect(0, 0, 300, 45.5);
    second.getBoundingClientRect = () => new window.DOMRect(0, 0, 300, 170);
    const dialog = reserveTurnHeights(body);
    expect(first.style.containIntrinsicBlockSize).toBe('auto 45.5px');
    expect(second.style.containIntrinsicBlockSize).toBe('auto 170px');
    first.remove();
    second.getBoundingClientRect = () => new window.DOMRect(0, 0, 390, 126);
    const drag = reserveTurnHeights(body);
    dialog.release();
    expect(first.style.contentVisibility).toBe('');
    expect(second.style.contentVisibility).toBe('auto');
    expect(second.style.containIntrinsicBlockSize).toBe('auto 126px');
    drag.release();
    expect(second.style.contentVisibility).toBe('');
    expect(second.style.containIntrinsicBlockSize).toBe('');
  } finally {
    dom.restore();
  }
});
