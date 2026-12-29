/** The play screen's instruments. Builds once, then only touches what changed. */
import { ENEMIES, isInverted, LANTERNS, OMENS, RELICS, STATIONS, TOOLS, TUTORIAL } from '../core/index';
import type { Dir, GameState } from '../core/index';
import { bellHurried, cap, DIRS, plural, type Phrase, type Reading } from '../app/telling';
import { keyFor, type CommandId, type KeyChoice } from '../app/input';
import { fill, h, setText } from './dom';
import { hasIcon, icon } from './icons';
import { floorRule } from '../app/rule';
import { LESSON_KEYS } from './story';

export type HudCommand =
  | { type: 'dir'; dir: Dir } | { type: 'turnMode' } | { type: 'shutter' } | { type: 'wait' } | { type: 'tool'; slot: number }
  | { type: 'look' } | { type: 'menu' } | { type: 'undo' } | { type: 'restart' } | { type: 'help' };

export interface Card { title: string; kicker?: string; lines: string[]; icon?: string; notes?: string[] }

/** What the next press will do, in words. */
export interface Saying { title: string; phrases: readonly Phrase[]; fatal?: boolean }

export interface Hud {
  root: HTMLElement;
  board: HTMLElement;
  update(state: GameState): void;
  /** `pressing`: the player is choosing something right now, so on small screens this goes before a hint. */
  forecast(f: Saying | null, hint: string | null, pressing?: boolean): void;
  /** Detail of whatever is pointed at. `floating` pins it over the board on small screens. */
  card(card: Card | null, floating: boolean, low?: boolean): void;
  log(lines: readonly string[]): void;
  announce(text: string): void;
  mode(m: { turn: boolean; look: boolean; tool: number | null; undo: boolean; help: boolean }): void;
  /** Show the keys the player has chosen. */
  keys(choice: KeyChoice): void;
  banner(title: string, text: string, kicker: string): void;
  hideBanner(): void;
  hint(h: { icon: string; text: string } | null): void;
}

const TONE_ICON: Record<Phrase['tone'], string> = { calm: 'dot', good: 'sword', held: 'held', free: 'free', bad: 'heart' };

export function readingCard(r: Reading, kind: string): Card {
  return { title: r.name, kicker: `${r.hp} health`, icon: kind, lines: [r.does, r.state, r.next], notes: r.traits };
}

/**
 * A control of the game acts the moment a finger lands on it. Browsers withhold the click of a tap that follows a swipe
 * closely, so waiting for the click would lose moves. Mouse, keyboard and assistive technology still click.
 */
function control(el: HTMLElement, act: () => void): void {
  let landed = -Infinity;
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || (el as HTMLButtonElement).disabled) return;
    landed = e.timeStamp;
    act();
  });
  el.addEventListener('click', (e) => {
    const same = e.detail > 0 && e.timeStamp - landed < 1500;
    landed = -Infinity;
    if (!same) act();
  });
}

export function createHud(command: (c: HudCommand) => void): Hud {
  /** Everything with a key on it, so that the labels can follow the player's choice. */
  const keyed: { id: CommandId | null; el: HTMLButtonElement; cap: HTMLElement }[] = [];
  const btn = (cls: string, label: string, id: CommandId | null, name: string, c: () => HudCommand): HTMLButtonElement => {
    const cap = h('kbd', { 'aria-hidden': 'true' }, id ? '' : 'Esc');
    const el = h('button', { type: 'button', class: `act ${cls}`, 'aria-label': label, title: label }, icon(name), h('span', { class: 'act-label' }, label), cap);
    control(el, () => command(c()));
    keyed.push({ id, el, cap });
    return el;
  };

  // left: where you are and what you have
  const floorName = h('h2', { class: 'place-name' });
  const floorNo = h('p', { class: 'place-no' });
  const omen = h('button', { type: 'button', class: 'omen', hidden: true });
  const hearts = h('div', { class: 'hearts', role: 'img' });
  const oilFill = h('span', { class: 'oil-fill' });
  const oilNum = h('span', { class: 'num' });
  const oil = h('div', { class: 'oil', role: 'img' }, icon('oil'), h('span', { class: 'oil-bar' }, oilFill), oilNum);
  const ashNum = h('span', { class: 'num' });
  const ash = h('div', { class: 'stat ash', role: 'img' }, icon('ash'), ashNum);
  const fires = h('div', { class: 'stat fires', role: 'img' });
  const bellNum = h('span', { class: 'num' });
  const bell = h('div', { class: 'stat bell', role: 'img' }, icon('bell'), bellNum);
  const countNum = h('span', { class: 'num' });
  const count = h('div', { class: 'stat count', role: 'img', hidden: true }, icon('wait'), countNum);
  const lampText = h('p', { class: 'lamp-text' });
  const boss = h('div', { class: 'boss', hidden: true });
  const relics = h('ul', { class: 'relics', 'aria-label': 'Relics' });
  const measure = (): void => { relics.classList.toggle('long', relics.scrollWidth > relics.clientWidth + 1); };
  new ResizeObserver(measure).observe(relics);
  const tutor = h('section', { class: 'tutor', hidden: true, 'aria-label': 'Lesson' });

  /** A text that is too long for its panel is set smaller, down to a size that can still be read. Beyond that it scrolls. */
  const holds = (el: HTMLElement): boolean => el.scrollHeight <= el.clientHeight + 1;
  const fit = (): void => {
    // Only the short layout gives the lesson a scrollable panel.
    if (document.documentElement.dataset.layout !== 'short') {
      tutor.removeAttribute('tabindex');
      return;
    }
    for (const size of [1, 0.94, 0.88]) {
      tutor.style.setProperty('--fit', String(size));
      if (holds(tutor)) { tutor.removeAttribute('tabindex'); return; }
    }
    tutor.tabIndex = 0;
  };
  new ResizeObserver(fit).observe(tutor);
  /**
   * Letters differ by a few pixels from browser to browser, so no forecast is short enough to rely on. One that is too
   * long is set closer: first as one running text, then with less between the lines. Its letters are as small as they may be.
   */
  const pack = (el: HTMLElement): void => {
    // On a wide screen the forecast grows with its contents. Measuring it here would lay out the whole turn.
    if (document.documentElement.dataset.layout === 'wide') return;
    for (const step of ['', 'close', 'closer']) {
      el.dataset.set = step;
      if (holds(el)) break;
    }
  };
  const refit = new ResizeObserver(([entry]) => pack(entry!.target as HTMLElement));

  // right: what will happen, and what you can do about it
  const fTitle = h('h3', { class: 'fc-title' });
  const fList = h('ul', { class: 'fc-list' });
  const fHint = h('p', { class: 'fc-hint' });
  const fc = h('section', { class: 'forecast', 'aria-label': 'What will happen' }, fTitle, fList, fHint);
  refit.observe(fc);
  const cardEl = h('section', { class: 'card', hidden: true, 'aria-label': 'Details' });
  const logEl = h('ol', { class: 'log', 'aria-label': 'Turn log' });
  let shown: string[] = [];
  const live = h('div', { class: 'sr', 'aria-live': 'polite', role: 'log' });

  const shutter = btn('shutter', 'Shutter', 'shutter', 'shutterOpen', () => ({ type: 'shutter' }));
  const wait = btn('wait', 'Wait', 'wait', 'wait', () => ({ type: 'wait' }));
  const turn = btn('turn', 'Turn', 'turn', 'turn', () => ({ type: 'turnMode' }));
  const look = btn('look', 'Look', 'look', 'look', () => ({ type: 'look' }));
  const menu = btn('menu', 'Menu', null, 'menu', () => ({ type: 'menu' }));
  const undo = btn('undo', 'Undo', 'undo', 'undo', () => ({ type: 'undo' }));
  const restart = btn('restart', 'Restart', 'restart', 'restart', () => ({ type: 'restart' }));
  const help = btn('help', 'Show a step', 'help', 'help', () => ({ type: 'help' }));
  help.hidden = true;
  const redo = h('div', { class: 'redo', hidden: true }, undo, restart, help);
  turn.setAttribute('aria-pressed', 'false');
  look.setAttribute('aria-pressed', 'false');
  const tools = [0, 1, 2].map((slot) => {
    const count = h('span', { class: 'charges' });
    const label = h('span', { class: 'act-label' });
    const face = h('span', { class: 'tool-icon' });
    const cap = h('kbd', { 'aria-hidden': 'true' });
    const el = h('button', { type: 'button', class: 'act tool', 'aria-pressed': 'false' },
      face, label, count, cap);
    keyed.push({ id: (['tool1', 'tool2', 'tool3'] as const)[slot]!, el, cap });
    control(el, () => command({ type: 'tool', slot }));
    return { el, count, label, face, id: '' };
  });
  const pad = h('div', { class: 'pad', role: 'group', 'aria-label': 'Move' }, ([0, 3, 1, 2] as Dir[]).map((dir) => {
    const el = h('button', { type: 'button', class: `pad-btn pad-${DIRS[dir]}`, 'aria-label': `Move ${DIRS[dir]}` }, icon('arrow'));
    control(el, () => command({ type: 'dir', dir }));
    return el;
  }));
  const dock = h('div', { class: 'dock' }, pad, h('div', { class: 'acts' }, h('div', { class: 'tools' }, tools.map((t) => t.el)), redo, h('div', { class: 'verbs' }, shutter, wait, turn, look, menu)));

  const board = h('div', { class: 'board', tabindex: 0, role: 'application', 'aria-roledescription': 'game board', 'aria-label': 'Board' });
  const bannerEl = h('div', { class: 'banner', hidden: true });
  const tipEl = h('button', { type: 'button', class: 'tip', hidden: true, title: 'Click to put this away', onclick: () => { api.hint(null); board.focus({ preventScroll: true }); } });
  const root = h('div', { class: 'hud' }, board,
    h('div', { class: 'rail left' },
      h('div', { class: 'place' }, floorNo, floorName, omen),
      h('div', { class: 'vitals' }, hearts, oil, h('div', { class: 'stats' }, count, fires, bell, ash), lampText),
      boss, relics, tutor),
    h('div', { class: 'rail right' }, h('div', { class: 'say' }, fc, tipEl), cardEl, logEl, dock), bannerEl, live);

  let relicKey = '';
  let omenKey = '';
  let current: GameState | null = null;
  let choice: KeyChoice = {};
  const show = (card: Card): void => api.card(card, true);
  omen.addEventListener('click', () => {
    const o = current?.floor.omen ? OMENS[current.floor.omen] : undefined;
    if (o) show({ title: o.name, kicker: 'Omen', lines: [o.text], icon: o.id });
  });

  const flash = (el: HTMLElement): void => {
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  };

  const api: Hud = {
    root,
    board,
    update(s) {
      const was = current;
      current = s;
      const p = s.player;
      const station = s.station === null ? undefined : STATIONS[s.station];
      setText(floorNo, station ? `Station ${s.station! + 1} of ${STATIONS.length}` : s.tutorial ? `Lesson ${s.floor.index} of ${TUTORIAL.length}` : `Floor ${s.floor.index} of 12${s.vigil ? `, vigil ${s.vigil}` : ''}`);
      setText(floorName, station ? station.title : s.tutorial ? TUTORIAL[s.floor.index - 1]?.title ?? s.floor.name : s.floor.name);
      if (omenKey !== (s.floor.omen ?? '')) {
        omenKey = s.floor.omen ?? '';
        const o = OMENS[omenKey];
        omen.hidden = !o;
        if (o) fill(omen, icon(o.id), o.name);
        omen.title = o?.text ?? '';
      }
      const hpKey = `${p.hp}/${p.maxHp}`;
      if (hearts.dataset.key !== hpKey) {
        hearts.dataset.key = hpKey;
        hearts.setAttribute('aria-label', `${p.hp} of ${p.maxHp} hearts`);
        fill(hearts, Array.from({ length: p.maxHp }, (_, i) => icon(i < p.hp ? 'heart' : 'heartEmpty', i < p.hp ? 'full' : 'spent')));
        if (was && p.hp < was.player.hp) flash(hearts);
      }
      root.classList.toggle('last-heart', p.hp === 1);
      oil.setAttribute('aria-label', `Oil ${p.oil} of ${p.maxOil}`);
      oilFill.style.setProperty('--oil', String(p.maxOil ? p.oil / p.maxOil : 0));
      setText(oilNum, String(p.oil));
      oil.classList.toggle('low', p.oil <= 10);
      setText(ashNum, String(p.ash));
      ash.setAttribute('aria-label', `${p.ash} ash`);
      ash.title = 'Ash: spend it at shrines';
      const lit = s.floor.braziers.filter((b) => b.lit).length;
      const total = s.floor.braziers.length;
      const fKey = `${lit}/${total}/${s.floor.stairsOpen}`;
      if (fires.dataset.key !== fKey) {
        fires.dataset.key = fKey;
        const label = s.floor.stairsOpen ? 'The stair is open' : `${lit} of ${plural(total, 'brazier')} lit`;
        fires.setAttribute('aria-label', label);
        fires.title = label;
        fill(fires, icon(s.floor.stairsOpen ? 'stair' : 'brazier'), h('span', { class: 'num' }, s.floor.stairsOpen ? 'Open' : `${lit}/${total}`));
        fires.classList.toggle('done', s.floor.stairsOpen);
      }
      count.hidden = redo.hidden = !station;
      if (station) {
        const said = `${plural(s.stats.turns, 'action')} taken. It can be done in ${station.par}.`;
        setText(countNum, `${s.stats.turns} of ${station.par}`);
        count.title = said;
        count.setAttribute('aria-label', said);
        count.classList.toggle('low', s.stats.turns > station.par);
      }
      fires.hidden = !!station && total === 0;
      bell.hidden = s.tutorial || !!s.goal;
      ash.hidden = oil.hidden = !!s.goal;
      // In the dark the bell counts double. Say so where the number is.
      const hurried = bellHurried(s);
      setText(bellNum, `${s.floor.gatherIn}${hurried ? ' \u00d72' : ''}`);
      bell.classList.toggle('hurried', hurried);
      bell.setAttribute('aria-label', `The Gathering in ${s.floor.gatherIn}, counting ${hurried ? 'two' : 'one'} a turn`);
      bell.title = `The Gathering: ${s.floor.boss ? 'at zero the bell wakes the keeper.' : 'at zero something new crawls out of the dark.'}${hurried ? ' Your shutter is closed, so the bell counts two a turn.' : ''}`;
      bell.classList.toggle('low', s.floor.gatherIn <= 5);
      setText(lampText, `${LANTERNS[p.lantern].name}, ${p.shutterOpen ? (p.oil <= 0 ? 'out of oil' : 'open') : 'closed'}, facing ${DIRS[p.dir]}.${s.shades ? ` ${plural(s.shades, 'shade')} behind you.` : ''}`);

      const bosses = s.enemies.filter((e) => ['sexton', 'saintA', 'saintB', 'drownedSun'].includes(e.kind));
      const high = bosses.length > 0 && isInverted(s);
      const rule = floorRule(s);
      const bKey = bosses.map((b) => `${b.kind}${b.hp}/${b.maxHp}`).join() + high + (rule?.id ?? '');
      if (boss.dataset.key !== bKey) {
        boss.dataset.key = bKey;
        boss.hidden = !bosses.length && !rule;
        fill(boss, bosses.map((b) => h('div', { class: 'boss-row', role: 'img', 'aria-label': `${ENEMIES[b.kind].name}: ${b.hp} of ${b.maxHp} health` },
          h('span', {}, ENEMIES[b.kind].name), h('span', { class: 'pips' }, Array.from({ length: b.maxHp }, (_, i) => h('i', { class: i < b.hp ? 'on' : '' }))))),
          bosses.some((b) => b.kind === 'drownedSun') ? h('p', { class: high ? 'tide high' : 'tide' }, high ? 'High tide: light frees, darkness holds.' : 'Low tide: light holds, darkness frees.') : null,
          rule ? h('p', { class: rule.id === 'tide' ? 'tide high' : 'tide' }, rule.text) : null);
      }

      const rKey = p.relics.join();
      if (relicKey !== rKey) {
        relicKey = rKey;
        fill(relics, p.relics.map((id) => {
          const r = RELICS[id];
          const card: Card = { title: r?.name ?? id, kicker: r ? `${cap(r.rarity)} relic` : 'Relic', lines: [r?.text ?? ''], icon: hasIcon(id) ? id : 'relic' };
          return h('li', {}, h('button', { type: 'button', class: `relic ${r?.rarity ?? ''}`, title: `${card.title}: ${card.lines[0]}`, 'aria-label': `${card.title}. ${card.lines[0]}`,
            onclick: () => show(card), onfocus: () => show(card), onmouseenter: () => api.card(card, false) }, icon(card.icon!)));
        }));
        measure();
      }

      tools.forEach((t, slot) => {
        const own = p.tools[slot];
        const info = own ? TOOLS[own.id] : undefined;
        t.el.disabled = !own || own.charges <= 0;
        t.el.classList.toggle('vacant', !own);
        if (t.id !== (own?.id ?? '-')) {
          t.id = own?.id ?? '-';
          fill(t.face, icon(own ? (hasIcon(own.id) ? own.id : 'tool') : 'dot'));
          setText(t.label, info?.name ?? 'Empty');
        }
        setText(t.count, own ? `${own.charges}/${own.maxCharges}` : '');
        const label = info && own ? `${info.name}, ${own.charges} of ${plural(own.maxCharges, 'charge')}. ${info.text}` : `Tool slot ${slot + 1}, empty`;
        t.el.setAttribute('aria-label', label);
        t.el.title = label;
      });
      const want = p.shutterOpen && p.oil > 0 ? 'shutterOpen' : 'shutterClosed';
      if (shutter.dataset.icon !== want) {
        shutter.dataset.icon = want;
        shutter.querySelector('svg')!.replaceWith(icon(want));
        const label = p.shutterOpen ? 'Close shutter' : 'Open shutter';
        shutter.setAttribute('aria-label', label);
        shutter.title = label;
      }
      shutter.classList.toggle('lit', want === 'shutterOpen');

      const lesson = s.tutorial ? TUTORIAL[s.floor.index - 1] : undefined;
      tutor.hidden = !lesson && !station;
      root.classList.toggle('lesson', !!lesson);
      if (station && tutor.dataset.key !== station.title) {
        tutor.dataset.key = station.title;
        fill(tutor, h('p', { class: 'flavour' }, station.epigraph), h('p', { class: 'goal' }, station.goal));
        fit();
      }
      // Once a lesson's point is made, say how to leave the room.
      const next = !lesson ? '' : s.floor.stairsOpen ? 'The stair is open. Walk onto it.' : [2, 3].includes(s.floor.index) && !s.enemies.length || s.floor.index === 4 && s.enemies.length < 2 ? 'Now light the brazier to open the stair.' : lesson.goal;
      if (lesson && tutor.dataset.key !== lesson.title + next) {
        tutor.dataset.key = lesson.title + next;
        fill(tutor, h('p', {}, lesson.text), h('p', { class: 'goal' }, next),
          LESSON_KEYS[s.floor.index - 1]?.touch ? [h('p', { class: 'how for-keys' }, LESSON_KEYS[s.floor.index - 1]!.keys((id) => keyFor(choice, id).label)), h('p', { class: 'how for-touch' }, LESSON_KEYS[s.floor.index - 1]!.touch)] : null);
        fit();
      }
      board.setAttribute('aria-label', `${s.floor.name}. ${plural(s.enemies.length, 'creature')}. Press ${keyFor(choice, 'look').label} to look around with the arrow keys.`);
    },
    forecast(f, hint, pressing = false) {
      fc.classList.toggle('fatal', !!f?.fatal);
      fc.parentElement!.classList.toggle('pressing', !!f?.fatal || pressing);
      setText(fTitle, f?.title ?? '');
      const key = f ? f.phrases.map((x) => x.tone + x.text).join('|') : '';
      if (fList.dataset.key !== key) {
        fList.dataset.key = key;
        fill(fList, f?.phrases.map((x) => h('li', { class: x.tone }, icon(TONE_ICON[x.tone]), h('span', {}, x.text))));
      }
      setText(fHint, hint ?? '');
      fHint.hidden = !hint;
      const now = `${f?.title}|${key}|${hint}`;
      if (fc.dataset.said !== now) { fc.dataset.said = now; pack(fc); }
    },
    card(card, floating, low = false) {
      cardEl.hidden = !card;
      cardEl.classList.toggle('floating', floating);
      cardEl.classList.toggle('below', low);
      const key = JSON.stringify(card);
      if (!card || cardEl.dataset.key === key) return;
      cardEl.dataset.key = key;
      fill(cardEl, h('header', {}, card.icon ? icon(card.icon) : null, h('div', {}, h('h3', {}, card.title), card.kicker ? h('p', { class: 'kicker' }, card.kicker) : null)),
        card.lines.filter(Boolean).map((l) => h('p', {}, l)), card.notes?.length ? h('p', { class: 'notes' }, `${card.notes.join('. ')}.`) : null);
    },
    log(lines) {
      // Keep the rows that carry over. The flex column pins the newest line to the bottom even when it overflows.
      const next = lines.slice(-12);
      let keep = Math.min(shown.length, next.length);
      while (keep && !shown.slice(-keep).every((line, i) => line === next[i])) keep--;
      while (logEl.childElementCount > keep) logEl.firstElementChild!.remove();
      for (const line of next.slice(keep)) logEl.append(h('li', {}, line));
      shown = next;
    },
    announce(text) {
      if (!text) return;
      live.append(h('p', {}, text));
      while (live.childElementCount > 6) live.firstElementChild!.remove();
    },
    mode(m) {
      turn.setAttribute('aria-pressed', String(m.turn));
      look.setAttribute('aria-pressed', String(m.look));
      root.classList.toggle('turning', m.turn);
      tools.forEach((t, i) => t.el.setAttribute('aria-pressed', String(m.tool === i)));
      help.hidden = !m.help;
      undo.disabled = !m.undo;
      restart.disabled = !m.undo;
    },
    keys(next) {
      choice = next;
      delete tutor.dataset.key;
      for (const k of keyed) if (k.id) setText(k.cap, keyFor(choice, k.id).label);
      if (current) api.update(current);
    },
    banner(title, text, kicker) {
      fill(bannerEl, h('p', { class: 'kicker' }, kicker), h('h2', {}, title), text ? h('p', { class: 'epigraph' }, text) : null);
      bannerEl.hidden = false;
      bannerEl.classList.remove('show');
      void bannerEl.offsetWidth;
      bannerEl.classList.add('show');
    },
    hideBanner() { bannerEl.hidden = true; },
    hint(it) {
      tipEl.hidden = !it;
      fc.parentElement!.classList.toggle('hinting', !!it);
      if (it) fill(tipEl, icon(it.icon), h('span', {}, it.text));
    },
  };
  return api;
}
