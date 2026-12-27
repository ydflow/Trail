// A closing dialog may still have a pending cleanup when another dialog or
// a sash drag takes over the same messages.
const owner = new WeakMap<HTMLElement, symbol>();

export function reserveTurnHeights(body: HTMLElement) {
  const turns = Array.from(body.querySelectorAll<HTMLElement>('.trail-message-list .trail-chat-turn'));
  // Read every height before writing any styles. Estimates move the scroll anchor.
  const bounds = turns.map(turn => turn.getBoundingClientRect());
  const token = Symbol();
  for (const [i, turn] of turns.entries()) {
    owner.set(turn, token);
    turn.style.containIntrinsicBlockSize = `auto ${bounds[i].height}px`;
    turn.style.contentVisibility = 'auto';
  }
  const release = () => {
    for (const turn of turns) {
      if (owner.get(turn) !== token) continue;
      owner.delete(turn);
      turn.style.removeProperty('content-visibility');
      turn.style.removeProperty('contain-intrinsic-block-size');
    }
  };
  return { turns, bounds, release };
}
