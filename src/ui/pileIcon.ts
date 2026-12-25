/** 三种符札共用金线镶边，靠牌面方向、堆叠方式和颜色区分。 */
export function pileIcon(tab: 'draw' | 'discard' | 'all'): string {
  const card = (x: number, y: number, turn: number, fill: string, ink: string, motif = '') =>
    `<g transform="translate(${x} ${y}) rotate(${turn})">
      <rect x="-18" y="-25" width="36" height="50" rx="3" fill="${fill}" stroke="#160f26" stroke-width="4"/>
      <rect x="-18" y="-25" width="36" height="50" rx="3" stroke="${ink}" stroke-width="1.8"/>
      <path stroke="${ink}" opacity=".82" d="M-14-16l5-5H9l5 5v32l-5 5H-9l-5-5Z"/>
      <path fill="${ink}" opacity=".17" d="M-17-24h34L-17 17Z"/>
      <path fill="${ink}" d="m0-17 2.5 3-2.5 3-2.5-3ZM0 17l-2.5-3 2.5-3 2.5 3Z"/>
      ${motif}
    </g>`;
  const star = '<path fill="#ffebbb" d="M0-12 3-3 11 0 3 3 0 12-3 3-11 0-3-3Z"/>';
  const arrow = '<path stroke="#13203f" stroke-width="1.5" fill="#fff4d2" d="M0-14 13 2 4-1 4 10H-4V-1L-13 2Z"/>';
  let faces: string;
  if (tab === 'all') {
    faces = card(28,43,-30,'#783540','#ffc78c') + card(57,43,30,'#783540','#ffc78c') +
      card(42,34,0,'#8a5625','#ffdf9b',star);
  } else if (tab === 'draw') {
    faces = card(34,49,-9,'#202c53','#719cc3') + card(40,43,-5,'#243e69','#90c8e2') +
      card(46,32,4,'#20537a','#b5f1ff',arrow) +
      '<path fill="#a9f8ff" d="m16 10 2 7 6 2-6 2-2 7-2-7-6-2 6-2ZM69 9l1 4 4 1-4 1-1 4-1-4-4-1 4-1Z"/>';
  } else {
    faces = card(34,44,-34,'#452b4c','#ad8297') + card(49,43,24,'#613047','#dea295') +
      card(41,42,-8,'#92354c','#ffc8a0',`<g transform="rotate(180)">${arrow}</g>`) +
      '<path fill="#fa9883" d="m17 8 2 11-6-4ZM65 8l5 4-6 8ZM35 1l4 9-6-3Z"/>';
  }
  return `<svg viewBox="0 0 84 82" aria-hidden="true" fill="none" stroke-linejoin="round">${faces}</svg>`;
}
