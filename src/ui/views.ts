/** Every full screen that is not the board. Each function returns a fresh element; none of them holds game state. */
import { ENEMIES, LANTERNS, MEND_HEARTS, OMENS, RELICS, STATIONS, TOOLS, VIGILS } from '../core/index';
import type { EnemyKind, GameState, LanternId, Offer } from '../core/index';
import { dailyLantern, shareText } from '../app/daily';
import { DEEDS, deedFor, hasLantern, isDone, lockedIds, topVigil, type Deed } from '../app/deeds';
import { LANTERN_IDS, type Profile, type RunKind, type RunRecord, type Settings } from '../app/profile';
import { helpExists, stationId } from '../app/stations';
import { offlineReady } from '../app/offline';
import { cap, listed, nameOf, plural } from '../app/telling';
import { bind, canBind, capOf, COMMAND_IDS, COMMANDS, keyFor, type CommandId, type KeyChoice } from '../app/input';
import { fill, h, setText } from './dom';
import { carriedPair, pairing } from './pairs';
import { hasIcon, icon, rule } from './icons';
import { counsel, ENDINGS, INSCRIPTIONS, PREMISE, RULES, STRATA, type Inscription } from './story';

const button = (label: string, onclick: () => void, cls = '', sub?: string): HTMLButtonElement =>
  h('button', { type: 'button', class: `btn ${cls}`.trim(), onclick }, h('span', {}, label), sub ? h('small', {}, sub) : null);

let ids = 0;
function sheet(title: string, cls: string, body: (Node | null)[], close?: () => void): HTMLElement {
  const id = `sheet-${++ids}`;
  return h('section', { class: `screen ${cls}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id },
    h('div', { class: 'sheet' },
      h('header', { class: 'sheet-head' }, h('h1', { id, tabindex: -1 }, title),
        close ? h('button', { type: 'button', class: 'close', 'aria-label': 'Close', onclick: close }, icon('close')) : null),
      rule(),
      h('div', { class: 'sheet-body' }, body)));
}

// ---------------------------------------------------------------- title

export function titleView(o: {
  resume: { floor: number; lantern: LanternId } | null; daily: { day: string; best: number | null }; notice: string | null; next: string | null;
  go: (to: 'resume' | 'new' | 'daily' | 'tutorial' | 'stations' | 'codex' | 'records' | 'settings' | 'credits') => void;
}): HTMLElement {
  const r = o.resume;
  return h('main', { class: 'screen title', 'aria-labelledby': 'game-name' },
    h('div', { class: 'title-block' },
      h('h1', { id: 'game-name' }, 'Vesperstone'), rule(),
      o.next ? h('p', { class: 'motto next' }, h('b', {}, 'Next: '), o.next) : h('p', { class: 'motto' }, 'Light holds them. Only darkness lets you end them.')),
    h('nav', { class: 'title-menu', 'aria-label': 'Main menu' },
      r ? button('Continue', () => o.go('resume'), 'primary', `Floor ${r.floor}, ${LANTERNS[r.lantern].name}`) : null,
      button(r ? 'New descent' : 'Descend', () => o.go('new'), r ? '' : 'primary'),
      button('Daily descent', () => o.go('daily'), '', o.daily.best === null ? 'The same for everyone today' : `Best today: ${o.daily.best}`),
      h('div', { class: 'title-row' }, button('Lessons', () => o.go('tutorial'), 'minor'), button('Stations', () => o.go('stations'), 'minor'), button('Codex', () => o.go('codex'), 'minor'), button('Ledger', () => o.go('records'), 'minor'),
        button('Settings', () => o.go('settings'), 'minor'), button('Credits', () => o.go('credits'), 'minor'))),
    o.notice ? h('p', { class: 'notice', role: 'status' }, o.notice) : null);
}

export const offerView = (yes: () => void, no: () => void): HTMLElement =>
  sheet('Before you go down', 'offer', [
    h('p', { class: 'lead' }, PREMISE),
    h('p', {}, 'Five short lessons teach the one rule everything here obeys. They take about three minutes, and you can leave them at any time.'),
    h('div', { class: 'row' }, button('Take the lessons', yes, 'primary'), button('Skip them', no)),
  ]);

// ---------------------------------------------------------------- stations

const DEPTHS = ['cloister', 'cistern', 'undersun'] as const;
export function stationsView(o: { best: Record<string, number>; helped: readonly string[]; start: (index: number) => void; back: () => void }): HTMLElement {
  const next = STATIONS.findIndex((_, i) => o.best[stationId(i)] === undefined);
  const card = (i: number): HTMLElement => {
    const s = STATIONS[i]!;
    const id = stationId(i);
    const best = o.best[id];
    const shown = o.helped.includes(id);
    const perfect = !shown && best !== undefined && best <= s.par;
    const said = best === undefined ? `Not yet solved. It can be done in ${s.par}.` : shown ? `Solved with help. It can be done in ${s.par}.` : perfect ? `Solved in ${best}, as few as it can be done in.` : `Solved in ${best}. It can be done in ${s.par}.`;
    return h('button', { type: 'button', class: `station ${best === undefined ? '' : 'done'} ${i === next ? 'next' : ''}`, 'aria-label': `${i + 1}. ${s.title}. ${said}`, title: said, onclick: () => o.start(i) },
      h('span', { class: 'num' }, String(i + 1)), h('strong', {}, s.title),
      h('small', {}, best === undefined ? `par ${s.par}` : shown ? [icon('help'), 'with help'] : [icon(perfect ? 'star' : 'check'), `${best} of ${s.par}`]));
  };
  const done = STATIONS.filter((_, i) => o.best[stationId(i)] !== undefined).length;
  return sheet('The Stations', 'stations', [
    h('p', { class: 'lead' }, 'Small rooms with one answer each. Nothing is left to chance, and anything can be taken back.'),
    h('p', { class: 'hint' }, `${done} of ${STATIONS.length} solved. Par is the fewest actions a station can be done in.`),
    ...DEPTHS.map((d, n) => h('section', {}, h('h2', {}, STRATA[d].name), h('div', { class: 'station-grid' }, STATIONS.slice(n * 8, n * 8 + 8).map((_, i) => card(n * 8 + i))))),
    h('div', { class: 'row' }, button('Back', o.back)),
  ], o.back);
}

export function solvedView(o: { index: number; actions: number; before: number | null; helped: boolean; next: () => void; again: () => void; all: () => void }): HTMLElement {
  const { title, par } = STATIONS[o.index]!;
  const last = o.index === STATIONS.length - 1;
  const best = o.before === null || o.helped ? '' : o.actions < o.before ? ` Your best before was ${o.before}.` : o.actions > o.before ? ` Your best is ${o.before}.` : '';
  return sheet(title, 'solved', [
    h('p', { class: 'lead' }, o.helped ? 'Solved with help. Come back when you have forgotten how, and it is yours.' : o.actions <= par ? `Solved in ${o.actions}. It cannot be done in fewer.` : `Solved in ${o.actions}. It can be done in ${par}.`),
    best ? h('p', { class: 'hint' }, best.trim()) : null,
    h('div', { class: 'row' }, last ? null : button('Next station', o.next, 'primary'), button('Again', o.again, last ? 'primary' : ''), button('All stations', o.all)),
  ]);
}

export const fallenView = (o: { help: (() => void) | null; undo: () => void; again: () => void; all: () => void }): HTMLElement => sheet('You fall', 'fallen', [
  h('p', { class: 'lead' }, 'One blow is enough here. Take back the last action, or as many as you like.'),
  h('div', { class: 'row' }, button('Undo', o.undo, 'primary'), o.help ? button('Show a step', o.help) : null, button('Start again', o.again), button('All stations', o.all)),
]);

// ---------------------------------------------------------------- lantern select

export function lanternView(o: { profile: Profile; start: (lantern: LanternId, vigil: number, seed: string) => void; back: () => void; first: LanternId; vigil: number }): HTMLElement {
  let chosen = hasLantern(o.profile, o.first) ? o.first : 'hooded';
  const max = topVigil(o.profile);
  let vigil = Math.min(o.vigil, max);
  const cards = new Map<LanternId, HTMLButtonElement>();
  const vName = h('strong', {});
  const vList = h('ul', { class: 'vigil-rules' });
  const seed = h('input', { type: 'text', id: 'seed', maxlength: 32, autocomplete: 'off', spellcheck: 'false', placeholder: 'left to chance' });
  const down = h('button', { type: 'button', class: 'step', 'aria-label': 'Lower vigil', onclick: () => setVigil(vigil - 1) }, '\u2212');
  const up = h('button', { type: 'button', class: 'step', 'aria-label': 'Raise vigil', onclick: () => setVigil(vigil + 1) }, '+');
  const select = (id: LanternId): void => {
    chosen = id;
    for (const [k, el] of cards) el.setAttribute('aria-checked', String(k === id));
  };
  const setVigil = (v: number): void => {
    vigil = Math.max(0, Math.min(max, v));
    setText(vName, `${vigil}. ${VIGILS[vigil]?.name ?? ''}`);
    fill(vList, VIGILS.slice(vigil ? 1 : 0, vigil + 1).map((x) => h('li', {}, x.text)));
    // Disabling the focused button would drop focus to the page, so these stay focusable.
    down.setAttribute('aria-disabled', String(vigil === 0));
    up.setAttribute('aria-disabled', String(vigil === max));
  };
  const grid = h('div', { class: 'lanterns', role: 'radiogroup', 'aria-label': 'Lantern' }, LANTERN_IDS.map((id) => {
    const open = hasLantern(o.profile, id);
    const deed = deedFor(id);
    const best = o.profile.bestByLantern[id];
    const wins = o.profile.winsByLantern[id] ?? 0;
    const el = h('button', { type: 'button', role: 'radio', 'aria-checked': 'false', 'aria-disabled': open ? null : 'true', class: `lantern ${open ? '' : 'locked'}`, 'data-id': id, onclick: () => { if (open) select(id); } },
      icon(open ? id : 'lock', 'big'),
      h('h3', {}, LANTERNS[id].name),
      h('p', {}, open ? LANTERNS[id].text : `To unlock: ${deed?.how ?? ''}`),
      open ? h('small', {}, wins ? `${plural(wins, 'ending')}, up to vigil ${o.profile.vigilByLantern[id] ?? 0}` : best ? `Deepest: floor ${best}` : 'Not yet carried') : deed ? meter(deed, o.profile) : null);
    cards.set(id, el);
    return el;
  }));
  select(chosen);
  setVigil(vigil);
  return sheet('Choose a lantern', 'lantern-select', [
    grid,
    h('div', { class: 'run-options' },
      !max ? null : h('div', { class: 'vigil' }, h('span', { class: 'label' }, 'Vigil'), h('div', { class: 'stepper' }, down, vName, up),
        vList, h('p', { class: 'hint' }, max < 8 ? `Each vigil adds a rule against you. Reach an ending at vigil ${max} to open vigil ${max + 1}.` : 'Every vigil is open.')),
      h('div', { class: 'seed' }, h('label', { class: 'label', for: 'seed' }, 'Seed'), seed, h('p', { class: 'hint' }, 'The same seed and lantern give the same descent.'))),
    h('div', { class: 'row' }, button('Descend', () => o.start(chosen, vigil, seed.value), 'primary'), button('Back', o.back)),
  ]);
}

function meter(d: Deed, p: Profile): HTMLElement {
  const [n, of] = d.progress(p);
  const at = Math.min(n, of);
  return h('span', { class: 'meter', role: 'img', 'aria-label': `${at} of ${of}` }, h('i', { style: `width:${(at / of) * 100}%` }), h('b', {}, `${at}/${of}`));
}

// ---------------------------------------------------------------- boon, path, shrine

interface OfferText { name: string; text: string; kicker: string; icon: string; flavour: string; tone: string; pair?: ReturnType<typeof pairing>; blocked?: boolean }
export function offerText(o: Offer, s: GameState): OfferText {
  const pair = carriedPair(o.id, [...s.player.relics, ...s.player.tools.map((t) => t.id)]);
  if (o.type === 'relic') {
    const r = RELICS[o.id];
    return { pair, name: r?.name ?? o.id, text: r?.text ?? '', flavour: r?.flavour ?? '', kicker: `${cap(r?.rarity ?? 'common')} relic`, icon: hasIcon(o.id) ? o.id : 'relic', tone: r?.rarity ?? '' };
  }
  if (o.type === 'tool') {
    const t = TOOLS[o.id];
    return { pair, name: t?.name ?? o.id, text: t?.text ?? '', flavour: '', kicker: s.player.tools.some((x) => x.id === o.id) ? 'You carry this: one more charge' : `Tool, ${plural(t?.charges ?? 0, 'charge')}`, icon: hasIcon(o.id) ? o.id : 'tool', tone: 'tool' };
  }
  if (o.type === 'omen') {
    const m = OMENS[o.id];
    return { name: m?.name ?? o.id, text: m?.text ?? '', flavour: '', kicker: 'Omen', icon: hasIcon(o.id) ? o.id : 'omen', tone: 'portent' };
  }
  // A shrine can have been stocked before Glass Heart was taken, or under older rules.
  if ((o.type === 'maxhp' || o.type === 'heal') && s.player.relics.includes('glass_heart')) {
    const name = o.type === 'maxhp' ? 'Fortify' : o.id === 'mend' ? 'Mend for ash' : 'Mend';
    return { name, text: 'Glass Heart prevents healing.', flavour: '', kicker: 'Mercy', icon: 'heart', tone: 'mercy', blocked: true };
  }
  if (o.id === 'mend') return { name: 'Mend for ash', text: `Recover ${plural(MEND_HEARTS, 'heart')} and still take a boon. Dearer each time.`, flavour: '', kicker: 'Beside your boon', icon: 'heart', tone: 'mercy' };
  const plain = {
    heal: ['Mend', o.id === 'soothe' ? 'Recover 1 heart.' : 'Recover 2 hearts.', 'heart'], oil: ['Refill', 'Add 30 oil to your lantern.', 'oil'], maxhp: ['Fortify', 'One more heart, for the rest of the descent. It comes full.', 'heart'],
  }[o.type];
  return { name: plain[0]!, text: plain[1]!, icon: plain[2]!, flavour: '', kicker: 'Mercy', tone: 'mercy' };
}

export function choiceView(o: {
  state: GameState; inscription: Inscription | null; hint: string | null; describe: (offer: Offer) => OfferText; decline: string; 
  /** Why this offer cannot be taken, or null when it can. */
  refusal: (index: number) => string | null;
  choose: (index: number) => void;
}): HTMLElement {
  const { state } = o;
  const kind = state.phase as 'boon' | 'path' | 'shrine';
  const p = state.player;
  const words = {
    boon: ['A boon', !p.relics.includes('glass_heart') && state.offers.some((x) => x.id === 'mend') ? 'Take one. Ash can mend you first.' : 'Take one thing with you.'],
    path: ['Two ways down', 'Each has something wrong with it.'],
    shrine: ['The shrine', `You carry ${p.ash} ash.`],
  }[kind];
  return sheet(words[0]!, `choice ${kind}`, [
    h('p', { class: 'lead' }, words[1]!),
    h('p', { class: 'status-line' }, h('span', {}, icon('heart'), `${p.hp}/${p.maxHp}`), h('span', {}, icon('oil'), `${p.oil}/${p.maxOil}`), h('span', {}, icon('ash'), String(p.ash))),
    h('div', { class: `offers n${state.offers.length}` }, state.offers.map((offer, i) => {
      const t = o.describe(offer);
      const no = t.blocked ? null : o.refusal(i);
      const disabled = t.blocked || no;
      return h('button', { type: 'button', class: `offer-card ${t.tone}`, 'aria-disabled': disabled ? 'true' : null, onclick: () => { if (!disabled) o.choose(i); } },
        icon(t.icon, 'big'),
        h('span', { class: 'kicker' }, t.kicker), h('strong', {}, t.name), h('span', { class: 'text' }, t.text),
        t.pair ? h('span', { class: t.pair.clash ? 'pair clash' : 'pair' }, t.pair.tip) : t.flavour ? h('em', {}, t.flavour) : null,
        offer.cost ? h('span', { class: 'cost' }, icon('ash'), `${offer.cost} ash${no === 'too dear' ? ', too dear' : ''}`) : null,
        no && no !== 'too dear' ? h('span', { class: 'no' }, no) : null);
    })),
    o.hint ? h('p', { class: 'hint first' }, o.hint) : null,
    kind === 'path' ? null : h('div', { class: 'row' }, button(kind === 'shrine' ? 'Leave' : 'Take nothing', () => o.choose(-1), '', o.decline || undefined)),
    o.inscription ? carving(o.inscription) : null,
  ]);
}

const carving = (i: Inscription): HTMLElement =>
  h('figure', { class: 'carving' }, h('blockquote', {}, i.text), h('figcaption', {}, i.where));

// ---------------------------------------------------------------- pause, confirm

export const pauseView = (o: { state: GameState; kind: RunKind; keys: KeyChoice; go: (to: 'back' | 'settings' | 'codex' | 'leave' | 'quit' | 'restart' | 'stations') => void }): HTMLElement =>
  sheet('Paused', 'pause', [
    h('p', { class: 'hint' }, o.kind === 'tutorial' ? 'Lessons' : o.kind === 'station' ? `Station ${o.state.station! + 1}, ${STATIONS[o.state.station!]!.title}` : `Seed ${o.state.seed}. Floor ${o.state.floor.index}, ${plural(o.state.stats.turns, 'turn')}, ${plural(o.state.stats.kills, 'kill')}.`),
    h('div', { class: 'stack' },
      button('Return', () => o.go('back'), 'primary'), button('Codex', () => o.go('codex')), button('Settings', () => o.go('settings')),
      o.kind === 'station' ? [button('Start again', () => o.go('restart')), button('All stations', () => o.go('stations'))]
        : [o.kind === 'tutorial' ? null : button('Save and leave', () => o.go('leave')), button(o.kind === 'tutorial' ? 'End the lessons' : 'Abandon this descent', () => o.go('quit'), 'danger')]),
    controls(o.keys),
  ], () => o.go('back'));

function controls(keys: KeyChoice): HTMLElement {
  const k = (...ids: CommandId[]): string => ids.map((id) => keyFor(keys, id).label).join(' ');
  const rows: [string, string][] = [
    [`Arrows, or ${k('north', 'west', 'south', 'east')}`, 'Step, strike, shove, light'], [`Shift or ${k('turn')}, then a direction`, 'Turn in place'], [k('shutter'), 'Shutter'], [k('wait'), 'Wait'],
    [k('tool1', 'tool2', 'tool3'), 'Tools'], [k('look'), 'Look around'], [helpExists() ? k('undo', 'restart', 'help') : k('undo', 'restart'), helpExists() ? 'Undo, start again, show a step (stations)' : 'Undo, start again (stations)'], ['Click', 'Act, or walk there'], ['Right click', 'Turn towards'],
    ['Swipe or tap', 'Act'], ['Hold', 'Inspect'], ['Pad: A, X, B', 'Confirm or wait, shutter, back'], ['Pad: LB, Y, RB', 'Turn, look, next tool'], ['Pad: Back', 'Undo (stations)'],
  ];
  return h('details', { class: 'controls', 'aria-label': 'Controls' }, h('summary', {}, 'Controls'), h('dl', {}, rows.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])));
}

export const confirmView = (o: { title: string; text: string; yes: string; no: string; answer: (yes: boolean) => void }): HTMLElement =>
  sheet(o.title, 'confirm', [h('p', {}, o.text), h('div', { class: 'row' }, button(o.no, () => o.answer(false), 'primary'), button(o.yes, () => o.answer(true), 'danger'))]);

// ---------------------------------------------------------------- settings

export function settingsView(o: { settings: Settings; durable: boolean; change: (patch: Partial<Settings>) => void; erase: () => void; carry: () => void; keys: () => void; back: () => void }): HTMLElement {
  const s = o.settings;
  const slider = (label: string, key: 'master' | 'music' | 'sfx' | 'textScale', min: number, max: number, step: number): HTMLElement => {
    const show = (v: number): string => `${Math.round(v * 100)}%`;
    const out = h('output', {}, show(s[key]));
    const input = h('input', { type: 'range', id: `set-${key}`, min, max, step, value: s[key] });
    input.addEventListener('input', () => { const v = Number(input.value); setText(out, show(v)); o.change({ [key]: v }); });
    return h('div', { class: 'setting' }, h('label', { for: `set-${key}` }, label), input, out);
  };
  const toggle = (label: string, key: 'contrast' | 'previewFirst' | 'confirmLast' | 'hints', note: string): HTMLElement => {
    const el = h('button', { type: 'button', role: 'switch', class: 'switch', id: `set-${key}`, 'aria-checked': String(s[key]), 'aria-describedby': `note-${key}` }, h('i'));
    let on = s[key];
    el.addEventListener('click', () => { on = !on; el.setAttribute('aria-checked', String(on)); o.change({ [key]: on }); });
    return h('div', { class: 'setting' }, h('label', { for: `set-${key}` }, label, h('small', { id: `note-${key}` }, note)), el);
  };
  const choice = <K extends 'motion' | 'pad' | 'quality' | 'flat'>(label: string, key: K, options: [Settings[K], string][]): HTMLElement => {
    const buttons = options.map(([value, text]) => {
      const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(s[key] === value) }, text);
      b.addEventListener('click', () => { buttons.forEach((x) => x.setAttribute('aria-checked', String(x === b))); o.change({ [key]: value } as Partial<Settings>); });
      return b;
    });
    return h('div', { class: 'setting' }, h('span', { id: `lab-${key}` }, label), h('div', { class: 'segments', role: 'radiogroup', 'aria-labelledby': `lab-${key}` }, buttons));
  };
  return sheet('Settings', 'settings', [
    h('h2', {}, 'Sound'), slider('Everything', 'master', 0, 1, 0.05), slider('Music', 'music', 0, 1, 0.05), slider('Effects', 'sfx', 0, 1, 0.05),
    h('h2', {}, 'Sight'), slider('Text size', 'textScale', 0.9, 1.5, 0.1), toggle('High contrast', 'contrast', 'Stronger edges on the board and in menus.'),
    choice('Board view', 'flat', [[false, '3D'], [true, 'Flat']]),
    choice('Motion', 'motion', [['system', 'As system'], ['reduced', 'Reduced'], ['full', 'Full']]),
    choice('Detail', 'quality', [['auto', 'Automatic'], ['high', 'High'], ['low', 'Low']]),
    h('h2', {}, 'Play'), toggle('Ask before a fatal move', 'confirmLast', 'When an action is certain to cost your last heart, it needs a second press.'),
    toggle('Show, then act', 'previewFirst', 'The first press shows what will happen. The second press does it.'),
    toggle('Hints', 'hints', 'A short word the first time something new appears.'),
    h('div', { class: 'setting erase' }, h('span', {}, 'Keys', h('small', {}, 'Put any command on another key.')), button('Change keys', o.keys)),
    choice('Direction pad', 'pad', [['auto', 'On touch'], ['show', 'Always'], ['hide', 'Never']]),
    h('div', { class: 'setting erase' }, h('span', {}, 'Saved progress', h('small', {}, `Lanterns, deeds, codex and ledger, kept in this browser.${offlineReady() ? ' The game itself is kept too, and opens without a network.' : ''}`)), button('Erase all progress', o.erase, 'danger')),
    h('div', { class: 'setting erase' }, h('span', {}, 'A copy elsewhere', h('small', {}, 'Browsers sometimes clear what a page has kept. Take your progress out as a text, or bring it in.')), button('Carry progress', o.carry)),
    o.durable ? null : h('p', { class: 'notice' }, 'This browser is not letting the game save. Progress will be lost when the page closes.'),
    h('div', { class: 'row' }, button('Done', o.back, 'primary')),
  ], o.back);
}

/** Progress out as a text, and back in. */
export function carryView(o: {
  text: string; copy: (text: string) => Promise<boolean>;
  /** Null while a descent is being played. Returns what to say. */
  bring: ((text: string) => string) | null; back: () => void;
}): HTMLElement {
  const out = h('textarea', { readonly: true, rows: 3, 'aria-label': 'Your progress as a text' });
  out.value = o.text;
  const copied = h('p', { class: 'hint', role: 'status' });
  const box = h('textarea', { rows: 3, 'aria-label': 'Text to bring in', spellcheck: 'false', autocomplete: 'off', placeholder: 'VESPERSTONE\u2026' });
  const said = h('p', { class: 'hint', role: 'status' });
  const { bring } = o;
  return sheet('Carry your progress', 'carry', [
    h('p', {}, 'This text holds everything you have done here, and the descent you are on. Keep it somewhere safe, or take it to another device.'),
    out,
    h('div', { class: 'row' }, button('Copy the text', () => { void o.copy(o.text).then((ok) => { setText(copied, ok ? 'Copied.' : 'Copying was refused. The text is marked: copy it yourself.'); if (!ok) { out.focus(); out.select(); } }); }, 'primary')),
    copied,
    h('h2', {}, 'Bring one in'),
    h('p', {}, bring ? 'It is joined with what is here. Nothing you have done here is lost.' : 'This can be done from the title, when no descent is being played.'),
    ...(bring ? [box, h('div', { class: 'row' }, button('Bring it in', () => { setText(said, bring(box.value)); })), said] : []),
  ], o.back);
}

export function keysView(o: { keys: KeyChoice; change: (keys: KeyChoice) => void; back: () => void }): HTMLElement {
  let { keys } = o;
  let open: CommandId | null = null;
  const said = h('p', { class: 'hint', role: 'status' });
  const caps = new Map<CommandId, HTMLButtonElement>();
  const show = (): void => {
    for (const [id, el] of caps) {
      const { label } = keyFor(keys, id);
      setText(el, id === open ? 'Press a key' : label);
      el.classList.toggle('listening', id === open);
      el.setAttribute('aria-label', `${COMMANDS[id].name}: ${id === open ? 'press a key' : label}`);
    }
  };
  const set = (next: KeyChoice): void => { keys = next; o.change(keys); };
  const list = h('dl', { class: 'keys' }, COMMAND_IDS.filter((id) => id !== 'help' || helpExists()).map((id) => {
    const el = h('button', { type: 'button', class: 'keycap', onclick: () => { open = open === id ? null : id; setText(said, open ? 'Press the new key, or Escape to leave it as it is.' : ''); show(); } });
    el.addEventListener('blur', () => { if (open === id) { open = null; show(); } });
    caps.set(id, el);
    return [h('dt', {}, COMMANDS[id].name), h('dd', {}, el)];
  }));
  // While a key is awaited it must reach nothing else: not the menu, not the button itself.
  list.addEventListener('keydown', (e) => {
    if (!open || e.repeat) return;
    e.preventDefault();
    e.stopPropagation();
    const id = open;
    if (e.code === 'Escape') { open = null; setText(said, ''); show(); return; }
    if (/^(Shift|Control|Alt|Meta)/.test(e.code)) return;
    if (!canBind(e)) { setText(said, 'That key is taken by the game or the browser. Try another.'); return; }
    const other = COMMAND_IDS.find((c) => c !== id && keyFor(keys, c).code === e.code);
    open = null;
    set(bind(keys, id, capOf(e)));
    setText(said, other ? `${COMMANDS[other].name} had that key and is now on ${keyFor(keys, other).label}.` : `${COMMANDS[id].name} is on ${keyFor(keys, id).label}.`);
    show();
  });
  list.addEventListener('keyup', (e) => { if (e.code === 'Space' && said.textContent) e.preventDefault(); });
  show();
  return sheet('Keys', 'keyboard', [
    h('p', { class: 'hint' }, 'Choose a command, then press its new key. The arrows, Enter, Escape, and Shift with a direction always work.'), list, said,
    h('div', { class: 'row' }, button('Done', o.back, 'primary'), button('As they were', () => { open = null; set({}); setText(said, 'Every key is back where it began.'); show(); })),
  ], o.back);
}

// ---------------------------------------------------------------- codex

export function codexView(profile: Profile, back: () => void): HTMLElement {
  const locked = lockedIds(profile);
  const entry = (name: string, ic: string, text: string, kicker = '', extra = ''): HTMLElement =>
    h('li', {}, icon(ic, 'big'), h('div', {}, h('h3', {}, name), kicker ? h('p', { class: 'kicker' }, kicker) : null, h('p', {}, text), extra ? h('p', { class: 'flavour' }, extra) : null));
  const hidden = (text: string, title = 'Not yet found'): HTMLElement => h('li', { class: 'unknown' }, icon('lock', 'big'), h('div', {}, h('h3', {}, title), h('p', {}, text)));
  const reason = (id: string): string => {
    const d = DEEDS.find((x) => x.opens?.includes(id));
    return d && locked.includes(id) ? `Joins the pool when you do this: ${d.how}` : 'It may be offered to you on the way down.';
  };
  const seen = [...profile.seenRelics, ...profile.seenTools];
  const kinds = Object.keys(ENEMIES) as EnemyKind[];
  const pages: [string, () => HTMLElement][] = [
    ['Rules', () => h('dl', { class: 'rules' }, RULES.map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]))],
    ['Creatures', () => h('ul', { class: 'entries' }, kinds.map((k) => {
      const e = ENEMIES[k];
      if (!profile.seenEnemies.includes(k)) return hidden('Something further down.', 'Not yet met');
      const kills = profile.killsByKind[k] ?? 0;
      const traits = [`${e.hp} health`, e.shovable ? '' : 'cannot be shoved', e.opaque ? '' : 'casts no shadow', kills ? `${kills} killed` : ''].filter(Boolean).join(', ');
      return entry(e.name, k, e.blurb, cap(traits));
    }))],
    ['Relics', () => h('ul', { class: 'entries' }, Object.values(RELICS).map((r) => profile.seenRelics.includes(r.id) ? entry(r.name, hasIcon(r.id) ? r.id : 'relic', r.text, `${cap(r.rarity)} relic`, pairing(r.id, seen)?.tip ?? r.flavour) : hidden(reason(r.id))))],
    ['Tools', () => h('ul', { class: 'entries' }, Object.values(TOOLS).map((t) => profile.seenTools.includes(t.id) ? entry(t.name, hasIcon(t.id) ? t.id : 'tool', t.text, plural(t.charges, 'charge'), pairing(t.id, seen)?.tip) : hidden(reason(t.id))))],
    ['Carvings', () => h('div', { class: 'carvings' }, (Object.keys(STRATA) as (keyof typeof STRATA)[]).map((s) => {
      const all = INSCRIPTIONS.filter((i) => i.stratum === s);
      const read = all.filter((i) => profile.readInscriptions.includes(i.id));
      return h('section', {}, h('h3', {}, STRATA[s].name), h('p', { class: 'kicker' }, `${read.length} of ${all.length} read`), read.map(carving));
    }))],
  ];
  return tabbed('Codex', 'codex', pages, back);
}

function tabbed(title: string, cls: string, pages: [string, () => HTMLElement][], back: () => void): HTMLElement {
  const panel = h('div', { class: 'panel', role: 'tabpanel', id: `${cls}-panel`, tabindex: 0 });
  const tabs = pages.map(([name, make]) => {
    const t = h('button', { type: 'button', role: 'tab', 'aria-selected': 'false', 'aria-controls': `${cls}-panel` }, name);
    t.addEventListener('click', () => {
      tabs.forEach((x) => x.setAttribute('aria-selected', String(x === t)));
      panel.setAttribute('aria-label', name);
      fill(panel, make());
      panel.scrollTop = 0;
    });
    return t;
  });
  tabs[0]!.click();
  return sheet(title, cls, [h('div', { class: 'tabs', role: 'tablist' }, tabs), panel], back);
}

// ---------------------------------------------------------------- ledger

export function recordsView(profile: Profile, day: string, back: () => void): HTMLElement {
  const t = profile.totals;
  const line = (label: string, value: string | number): Node[] => [h('dt', {}, label), h('dd', {}, String(value))];
  const wins = profile.history.filter((r) => r.won);
  const fastest = wins.length ? Math.min(...wins.map((r) => r.turns)) : null;
  const best = profile.history.length ? Math.max(...profile.history.map((r) => r.score)) : null;
  return tabbed('Ledger', 'records', [
    ['Deeds', () => {
      const deed = (d: Deed): HTMLElement => {
        const done = isDone(d, profile);
        return h('li', { class: done ? 'done' : '' }, icon(done ? 'check' : 'lock'),
          h('div', {}, h('h3', {}, d.name), h('p', {}, d.how), done && d.letter ? h('blockquote', { class: 'letter' }, d.letter) : h('p', { class: 'kicker' }, `${done ? 'Unlocked' : 'Unlocks'}: ${d.gives}`)), done ? null : meter(d, profile));
      };
      const written = DEEDS.filter((d) => d.letter);
      return h('div', {}, h('ul', { class: 'deeds' }, DEEDS.filter((d) => !d.letter).map(deed)),
        h('h2', {}, 'Letters'), h('p', { class: 'hint' }, `Written by the lamplighter before you, and never sent. You have found ${written.filter((d) => isDone(d, profile)).length} of ${written.length}.`),
        h('ul', { class: 'deeds' }, written.map(deed)));
    }],
    ['Descents', () => profile.history.length ? h('ol', { class: 'history' }, profile.history.map((r) =>
      h('li', { class: r.won ? 'won' : '' }, icon(r.lantern), h('div', {}, h('strong', {}, r.won ? (r.ending === 'dusk' ? 'Evening' : 'A long afternoon') : r.left ? `Turned back on floor ${r.floor}` : `Floor ${r.floor}${r.killedBy ? `, ${nameOf(r.killedBy)}` : ''}`),
        h('p', { class: 'kicker' }, `${r.at.slice(0, 10)}${r.kind === 'daily' ? ', daily' : ''}, vigil ${r.vigil}, ${plural(r.turns, 'turn')}, ${plural(r.kills, 'kill')}, seed ${r.seed}`)), h('span', { class: 'num' }, String(r.score)))))
      : h('p', { class: 'empty' }, 'No descents yet. The first line is yours to write.')],
    ['Vigils', () => {
      const open = topVigil(profile);
      const levels = VIGILS.map((_, v) => v);
      return h('div', {}, h('p', {}, 'Reach an ending to open the next vigil, with any lantern. Each vigil adds one rule against you and keeps those before it.'),
        h('div', { class: 'vigil-table' }, LANTERN_IDS.map((id) => {
          const won = profile.vigilByLantern[id];
          const said = won === undefined ? 'no ending yet' : `endings up to vigil ${won}`;
          return h('div', { class: 'vigil-row', role: 'img', 'aria-label': `${LANTERNS[id].name}: ${said}` }, icon(id), h('span', {}, LANTERNS[id].name),
            h('span', { class: 'marks' }, levels.map((v) => h('i', { class: won !== undefined && v <= won ? 'lit' : v <= open ? 'open' : '' }, String(v)))));
        })),
        h('ol', { class: 'vigil-list' }, VIGILS.map((v, i) => h('li', { class: i <= open ? '' : 'closed' }, h('span', { class: 'num' }, String(i)), h('div', {}, h('h3', {}, v.name), h('p', {}, i <= open ? v.text : `Opens when you reach an ending at vigil ${i - 1}.`))))));
    }],
    ['Daily', () => {
      const days = Object.entries(profile.daily);
      return h('div', {}, h('p', {}, `One descent for everyone, from midnight to midnight UTC. Today, ${day}: the ${LANTERNS[dailyLantern(day)].name}, lent to you if need be. Every relic can appear.`),
        days.length ? calendar(profile, day) : null,
        days.length ? h('ol', { class: 'history' }, days.map(([d, r]) => h('li', { class: r.won ? 'won' : '' }, icon(dailyLantern(d)), h('div', {}, h('strong', {}, d), h('p', { class: 'kicker' }, `${r.won ? 'Won' : `Floor ${r.floor}`}, ${plural(r.tries, 'try', 'tries')}`)), h('span', { class: 'num' }, String(r.score)))))
          : h('p', { class: 'empty' }, 'No daily descents yet.'));
    }],
    ['Totals', () => h('dl', { class: 'totals' }, line('Descents', t.runs), line('Endings', t.wins), line('Deepest floor', t.deepest || 'None'), line('Best score', best ?? 'None'),
      line('Fastest ending', fastest === null ? 'None' : plural(fastest, 'turn')), line('Creatures killed', t.kills), line('Dropped into pits', t.pitKills), line('Braziers lit', t.braziers), line('Turns taken', t.turns),
      LANTERN_IDS.flatMap((id) => line(LANTERNS[id].name, `${plural(profile.winsByLantern[id] ?? 0, 'ending')}, deepest ${profile.bestByLantern[id] ?? 0}`)))],
  ], back);
}

/** The last four weeks: how deep each daily descent went. */
function calendar(profile: Profile, today: string): HTMLElement {
  const end = Date.parse(`${today}T00:00:00Z`);
  const days = Array.from({ length: 28 }, (_, i) => new Date(end - (27 - i) * 86_400_000).toISOString().slice(0, 10));
  const played = Object.values(profile.daily);
  const depth = played.map((r) => r.floor).sort((a, b) => a - b);
  const won = played.filter((r) => r.won).length;
  return h('figure', { class: 'calendar' },
    h('div', { class: 'weeks', role: 'img', 'aria-label': `The last four weeks: played on ${plural(days.filter((d) => profile.daily[d]).length, 'day')}.` }, days.map((d) => {
      const r = profile.daily[d];
      return h('span', { class: `day ${r ? 'played' : ''} ${r?.won ? 'won' : ''} ${d === today ? 'today' : ''}`, title: r ? `${d}: ${r.won ? 'an ending' : `floor ${r.floor}`}, score ${r.score}` : d }, h('i', { style: `height:${((r?.floor ?? 0) / 12) * 100}%` }), h('b', {}, String(Number(d.slice(8)))));
    })),
    h('figcaption', {}, `${plural(played.length, 'daily descent')} in the book. ${won ? `${plural(won, 'ending')}. ` : ''}Your usual depth is floor ${depth[depth.length >> 1]}, your deepest floor ${depth[depth.length - 1]}.`));
}

// ---------------------------------------------------------------- summary, credits

export function summaryView(o: {
  record: RunRecord; state: GameState; line: string; deeds: Deed[]; day: string | null; vigilOpened: number | null;
  /** A deed worth trying next. */
  toTry: string;
  /** Creatures met for the first time, and the deepest floor before this descent. */
  met: readonly string[]; deepest: number | null;
  again: () => void; title: () => void;
  /** Null for the daily descent, which has its own lantern. */
  lantern: (() => void) | null;
  /** Null when there is nothing to look back at. */
  replay: (() => void) | null; share: (text: string) => Promise<boolean>;
}): HTMLElement {
  const { record: r, state } = o;
  const end = r.ending ? ENDINGS[r.ending] : null;
  const killer = r.killedBy ? nameOf(r.killedBy) : null;
  const text = shareText(r, o.day, { lantern: LANTERNS[r.lantern].name.replace(/ (Lantern|Lamp)$/, ''), killer });
  const box = h('textarea', { readonly: true, rows: 3, hidden: true, 'aria-label': 'Result to copy' });
  const said = h('p', { class: 'hint', role: 'status' });
  const share = button('Copy result', () => {
    void o.share(text).then((ok) => {
      setText(said, ok ? 'Copied.' : 'Copying was refused. Here is the text to copy yourself.');
      if (!ok) { box.value = text; box.hidden = false; box.focus(); box.select(); }
    });
  });
  const next = r.won || r.left ? null : counsel(r.killedBy);
  // Whoever has reached the end knows how deep it was.
  const news = r.won ? [] : [
    o.met.length > 3 ? `Met for the first time: ${o.met.length} creatures. The codex tells of them.` : o.met.length ? `Met for the first time: ${listed(o.met.map((k) => nameOf(k)))}.` : '',
    o.deepest !== null && r.floor > o.deepest && r.floor > 1 ? (o.deepest ? `Your deepest floor yet. It was ${o.deepest}.` : 'Your deepest floor yet.') : '',
  ].filter(Boolean);
  const stat = (name: string, value: string | number, label: string): HTMLElement => h('div', { class: 'tally' }, icon(name), h('b', {}, String(value)), h('span', {}, label));
  return sheet(end ? end.title : r.left ? 'Turned back' : 'The lamp goes out', `summary ${r.won ? 'won' : 'lost'} ${r.ending ?? ''}`, [
    end ? h('div', { class: 'ending' }, end.text.map((t) => h('p', {}, t))) : h('p', { class: 'lead' }, r.left ? 'The stair is still there. So is everything on it.' : o.line),
    h('p', { class: 'fate' }, r.won ? `You reached the end in ${plural(r.turns, 'turn')}.` : r.left ? `You left on floor ${r.floor}.` : `${killer ? `${cap(killer)} killed you` : 'You died'} on floor ${r.floor}, ${state.floor.name}.`),
    next ? h('p', { class: 'counsel' }, h('b', {}, 'Next time: '), next) : null,
    o.deeds.length || o.vigilOpened !== null || news.length ? h('section', { class: 'unlocked' }, h('h2', { class: 'sr' }, 'New'), h('ul', {}, news.map((t) => h('li', {}, icon('star'), h('span', {}, t))), o.deeds.map((d) => h('li', {}, icon('check'), h('span', {}, h('strong', {}, d.name), `: ${d.gives}${d.letter ? ', to read in the ledger' : ''}`))),
      o.vigilOpened !== null ? h('li', {}, icon('check'), h('span', {}, h('strong', {}, `Vigil ${o.vigilOpened}`), ` is open: ${VIGILS[o.vigilOpened]?.name ?? ''}`)) : null)) : null,
    end?.note ? h('p', { class: 'hint to-try' }, end.note) : h('p', { class: 'hint to-try' }, h('b', {}, 'Next: '), o.toTry),
    h('div', { class: 'tallies' }, stat('stair', r.floor, 'floor'), stat('wait', r.turns, 'turns'), stat('sword', r.kills, 'kills'), stat('brazier', state.stats.braziersLit, 'braziers'), stat('ash', r.ash, 'ash'), stat('omen', r.score, 'score')),
    state.player.relics.length ? h('ul', { class: 'relics', 'aria-label': 'Relics carried' }, state.player.relics.map((id) => h('li', { class: 'relic', title: RELICS[id]?.name ?? id }, icon(hasIcon(id) ? id : 'relic'), h('span', { class: 'sr' }, RELICS[id]?.name ?? id)))) : null,
    o.replay ? h('div', { class: 'look-back' }, button('See how it ended', o.replay)) : null,
    h('div', { class: 'row' }, button(r.won ? 'Descend again' : 'Try again', o.again, 'primary'), o.lantern ? button('Lanterns', o.lantern) : null, share, button('Title', o.title)),
    said, box, h('p', { class: 'hint' }, `Seed ${r.seed}`),
  ]);
}

/** The bar under a replay. The board and the words beside it are the usual ones. */
export const replayView = (o: { back: () => void; on: () => void; close: () => void }): HTMLElement =>
  h('section', { class: 'screen replay', role: 'dialog', 'aria-labelledby': 'replay-at' }, h('div', { class: 'replay-bar' },
    h('h1', { id: 'replay-at', role: 'status' }),
    h('div', { class: 'replay-steps' }, button('Back', o.back, 'back'), button('Forward', o.on, 'on primary')), button('Close', o.close)));
export function tellReplay(view: Element, text: string, back: boolean, on: boolean): void {
  setText(view.querySelector('h1')!, text);
  // Not disabled: the focus would fall out of the button.
  view.querySelector('.back')!.setAttribute('aria-disabled', String(!back));
  view.querySelector('.on')!.setAttribute('aria-disabled', String(!on));
}

export const creditsView = (back: () => void): HTMLElement => sheet('Credits', 'credits', [
  h('p', { class: 'lead' }, 'Vesperstone'),
  h('p', {}, 'Every image is computed as you look at it and every sound as you hear it. There are no recordings, photographs, fonts or files from anywhere else.'),
  h('p', {}, 'The game does not contact any server while you play. What you have done is kept in this browser and nowhere else.'),
  h('p', {}, 'Set in whichever good serif your device already has.'),
  h('p', { class: 'flavour' }, 'For anyone who has ever checked behind the door with the light still on.'),
  h('div', { class: 'row' }, button('Back', back, 'primary')),
], back);

export const failureView = (detail: string): HTMLElement => sheet('No light here', 'failure', [
  h('p', {}, 'Vesperstone draws with WebGL2, which this browser does not offer. Turn on hardware acceleration, or use a current Firefox, Chrome, Edge or Safari.'),
  h('p', { class: 'hint' }, detail)]);
