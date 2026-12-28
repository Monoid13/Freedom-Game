/** Line icons drawn for this game on a 24 unit grid, in the manner of small wood engravings. */
const P: Record<string, string> = {
  heart: '<path class="f" d="M12 20.5C5 15.5 3 12 3 8.8 3 6 5 4 7.4 4c2 0 3.6 1.1 4.6 3 1-1.9 2.6-3 4.6-3C19 4 21 6 21 8.8c0 3.2-2 6.7-9 11.7z"/>',
  heartEmpty: '<path d="M12 20.5C5 15.5 3 12 3 8.8 3 6 5 4 7.4 4c2 0 3.6 1.1 4.6 3 1-1.9 2.6-3 4.6-3C19 4 21 6 21 8.8c0 3.2-2 6.7-9 11.7z"/><path d="M10 9l3 3-2 2 2 3"/>',
  oil: '<path class="f" d="M12 3c4 5 6.5 8.2 6.5 11.6a6.5 6.5 0 0 1-13 0C5.500 11.200 8 8 12 3z"/><path class="n" d="M9 15a3 3 0 0 0 3 3"/>',
  ash: '<path d="M4 19h16M6 19c0-4 3-7 6-7s6 3 6 7"/><path d="M9 9c-1.500-2 1.500-3 0-5M14 9c-1.500-2 1.500-3 0-5"/><path d="M9 16h2M13 15h2"/>',
  bell: '<path d="M12 4v2M6 17c1.500-1.500 1.500-3 1.500-5a4.500 4.500 0 0 1 9 0c0 2 0 3.500 1.500 5zM4.500 17h15"/><path class="f" d="M10.500 19h3l-1.500 2z"/>',
  stair: '<path d="M4 6h5v4h4v4h4v4h3M4 6v13h16"/>',
  brazier: '<path d="M5 13h14l-2 4H7zM8 17l-1.500 4M16 17l1.500 4"/><path class="f" d="M12 3c2.500 3 3.500 4.500 3.500 6.200A3.400 3.400 0 0 1 12 12.500a3.400 3.400 0 0 1-3.500-3.300C8.500 7.500 9.500 6 12 3z"/>',
  shutterOpen: '<path d="M8 6h8l1.500 3v9h-11V9zM9.500 6V4h5v2M5.500 21h13M6.500 18l-1 3M17.500 18l1 3"/><path class="f" d="M12 9.500c1.700 2 2.300 3 2.300 4.300a2.300 2.300 0 0 1-4.600 0c0-1.300.6-2.300 2.300-4.300z"/><path d="M20.500 12h2M1.500 12h2M19.800 7.500l1.700-1M4.200 7.500l-1.700-1"/>',
  shutterClosed: '<path d="M8 6h8l1.500 3v9h-11V9zM9.500 6V4h5v2M5.500 21h13M6.500 18l-1 3M17.500 18l1 3"/><path d="M8.500 11h7M8.500 13.500h7M8.500 16h7"/>',
  wait: '<path d="M7 3h10M7 21h10M8 3c0 5 8 6 8 9s-8 4-8 9M16 3c0 5-8 6-8 9s8 4 8 9"/><path class="f" d="M12 15.500l3 4.500H9z"/>',
  turn: '<path d="M19 12a7 7 0 1 1-2.500-5.400"/><path d="M17 2.500v4.500h-4.500"/><path class="f" d="M12 9l2 5h-4z"/>',
  look: '<path d="M2.500 12c3-4.500 6-6.500 9.500-6.500s6.500 2 9.500 6.500c-3 4.500-6 6.500-9.500 6.500S5.500 16.500 2.500 12z"/><circle class="f" cx="12" cy="12" r="3"/>',
  help: '<path d="M12 3a6 6 0 0 1 3.500 10.900V16.500h-7v-2.600A6 6 0 0 1 12 3zM9.500 19h5M10.500 21.500h3"/>',
  undo: '<path d="M8 5L3.500 9.500 8 14M4 9.500h9.500a5.500 5.500 0 0 1 0 11H8"/>',
  restart: '<path d="M5 12a7 7 0 1 0 2.500-5.400"/><path d="M7 2.500v4.500h4.500"/>',
  star: '<path class="f" d="M12 3c1 4.500 3.500 7 8 8-4.500 1-7 3.500-8 8-1-4.500-3.500-7-8-8 4.500-1 7-3.500 8-8z"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/><path class="f" d="M11 5h2v2h-2zM7 11h2v2H7zM15 17h2v2h-2z"/>',
  arrow: '<path class="f" d="M12 4l7 9h-4.500v7h-5v-7H5z"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  sword: '<path d="M19 4l-1 5-8.500 8.500-3-3L15 6zM5 14l5 5M7.500 16.500L4 20"/>',
  skull: '<path d="M5 11a7 7 0 0 1 14 0c0 2.500-1 4-2.500 5v3.500h-9V16C6 15 5 13.500 5 11zM10.500 19.500V17M13.500 19.500V17"/><circle class="f" cx="9.300" cy="11.500" r="1.500"/><circle class="f" cx="14.700" cy="11.500" r="1.500"/>',
  held: '<path d="M6 21V10l2.500-5h7L18 10v11zM4 21h16"/><path d="M9.500 11h5M12 11v6"/>',
  free: '<path d="M4 20c2-1 3-3 3-6 0-5 2-9 5-9s5 4 5 9c0 3 1 5 3 6"/><path class="f" d="M9 11.500l2 .8-1.800 1zM15 11.500l-2 .8 1.800 1z"/>',
  lock: '<path d="M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3"/><path class="f" d="M11 14h2v3h-2z"/>',
  check: '<path d="M4.500 12.500l5 5L19.500 6.500"/>',
  dot: '<circle class="f" cx="12" cy="12" r="3"/>',
  tablet: '<path d="M6 21V8a6 6 0 0 1 12 0v13zM4 21h16M9 10h6M9 13h6M9 16h4"/>',
  relic: '<path d="M12 3l5 5-5 13L7 8zM7 8h10M12 8v13"/>',
  tool: '<path d="M7 4h10M9 4v5l-3 5v6h12v-6l-3-5V4M6 14h12"/>',
  omen: '<path d="M12 3v18M3 12h18M6 6l12 12M18 6L6 18"/><circle class="f" cx="12" cy="12" r="2.500"/>',
  hooded: '<path d="M8 8h8l2 10H6zM9 8c0-5 6-5 6 0M5 21h14"/><path class="f" d="M12 10.500c1.500 2 2 2.700 2 3.700a2 2 0 0 1-4 0c0-1 .5-1.700 2-3.700z"/><path d="M4 9l3-3M20 9l-3-3"/>',
  bullseye: '<path d="M4 8h9v9H4zM6 8V5h5v3M3 20h11"/><circle class="f" cx="8.500" cy="12.500" r="2.300"/><path d="M13 10.500h9M13 14.500h9"/>',
  votive: '<path d="M8 13h8v7H8zM6 20h12"/><path class="f" d="M12 5.500c1.800 2.300 2.300 3.200 2.300 4.200a2.300 2.300 0 0 1-4.600 0c0-1 .5-1.900 2.300-4.200z"/><path d="M4 12a8 8 0 0 1 16 0"/>',
  janus: '<path d="M9 7h6v11H9zM10 7V4h4v3M7 21h10"/><path class="f" d="M12 9.500c1.200 1.600 1.600 2.300 1.600 3.200a1.600 1.600 0 0 1-3.200 0c0-.9.4-1.600 1.600-3.200z"/><path d="M6.500 12.500l-5-3M6.500 13.500l-5 3M17.500 12.500l5-3M17.500 13.500l5 3"/>',
};

export const hasIcon = (name: string): boolean => name in P;

/** Decorative by default: the words next to an icon carry the meaning. */
export function icon(name: string, cls = ''): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `icon ${cls}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = P[name] ?? P.dot!;
  return svg;
}

export const addIcons = (more: Record<string, string>): void => void Object.assign(P, more);

/** A ruled ornament with a flame at its centre. */
export function rule(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 240 16');
  svg.setAttribute('class', 'rule');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<path d="M0 8h100M140 8h100M20 5h72M148 5h72" /><path class="f" d="M120 1c3.500 4 5 6 5 8.500a5 5 0 0 1-10 0C115 7 116.500 5 120 1z"/><path d="M104 8l4-3 4 3-4 3zM128 8l4-3 4 3-4 3z"/>';
  return svg;
}
