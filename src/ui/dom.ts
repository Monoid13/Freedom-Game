type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown>;

/** Tiny element builder. `on*` props are listeners, everything else is an attribute; false and null are skipped. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}

export function append(el: Element, children: Child[]): void {
  for (const c of children) {
    if (Array.isArray(c)) append(el, c);
    else if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  }
}

export function fill(el: Element, ...children: Child[]): void {
  el.textContent = '';
  append(el, children);
}

/** Write text only when it changed, so screen readers and layout are left in peace. */
export function setText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

/**
 * A page inside another page may not take the focus before somebody has touched it: it would take the keys from whatever is around it.
 * Until then nothing is focused, and the first key or touch puts that right.
 */
let mayFocus = typeof window === 'undefined' || window.parent === window;
// Only what somebody did counts. Some browsers let a frame take the focus by itself, and would not refuse.
if (!mayFocus) for (const sign of ['focus', 'pointerdown', 'keydown']) window.addEventListener(sign, () => { mayFocus = true; }, { capture: true, once: true });
export function focusOn(el: HTMLElement | null | undefined): void { if (el && mayFocus) el.focus({ preventScroll: true }); }

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], textarea, [tabindex="0"]';
export const focusables = (root: Element): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => e.offsetParent !== null);

/** Move focus in a direction by geometry, so grids, lists and rows all behave as they look. */
export function moveFocus(root: Element, dx: number, dy: number): void {
  const items = focusables(root);
  if (!items.length) return;
  const active = document.activeElement as HTMLElement | null;
  if (!active || !items.includes(active)) { items[0]!.focus(); return; }
  const a = active.getBoundingClientRect();
  let best: HTMLElement | null = null;
  let bestCost = Infinity;
  for (const el of items) {
    if (el === active) continue;
    const b = el.getBoundingClientRect();
    const main = dx ? (dx > 0 ? b.left - a.right : a.left - b.right) : (dy > 0 ? b.top - a.bottom : a.top - b.bottom);
    if (main < -Math.min(dx ? a.width : a.height, dx ? b.width : b.height) / 2) continue;
    const gap = dx ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
    const skew = dx ? Math.abs(b.top + b.height / 2 - a.top - a.height / 2) : Math.abs(b.left + b.width / 2 - a.left - a.width / 2);
    const cost = Math.max(0, main) + gap * 4 + skew * 0.3;
    if (cost < bestCost) { bestCost = cost; best = el; }
  }
  if (!best && dy) {
    const i = items.indexOf(active) + dy;
    best = items[(i + items.length) % items.length]!;
  }
  best?.focus();
  best?.scrollIntoView({ block: 'nearest' });
}
