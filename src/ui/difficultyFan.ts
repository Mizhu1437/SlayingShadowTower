/** 纸扇与扇骨共用一个支点。切换难度只改变扇面的染色和题字。 */
export function difficultyFan(): string {
  const angles = Array.from({length: 25}, (_, i) => (i - 12) * 6.5);
  const point = (angle: number, r: number) => {
    const a = angle * Math.PI / 180;
    return `${(440 + Math.sin(a)*r).toFixed(2)},${(438 - Math.cos(a)*r).toFixed(2)}`;
  };
  const arc = (r: number) => angles.map(a => point(a, r)).join(' ');
  const paper = `${arc(416)} ${angles.slice().reverse().map(a => point(a,118)).join(' ')}`;
  const maple = (x:number, y:number, scale:number, angle:number) =>
    `<use href="#fan-leaf" transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})"/>`;
  return `<svg class="d-fan" viewBox="0 0 880 500" fill="none" aria-hidden="true">
    <defs>
      <clipPath id="fan-face"><polygon points="${paper}"/></clipPath>
      <linearGradient id="fan-sky" x2="0" y2="1">
        <stop stop-color="#121534"/><stop offset=".37" stop-color="currentColor"/>
        <stop offset=".81" stop-color="#302342"/><stop offset="1" stop-color="#121328"/>
      </linearGradient>
      <linearGradient id="fan-gold">
        <stop stop-color="#8a5233"/><stop offset=".2" stop-color="#ffdea4"/>
        <stop offset=".4" stop-color="#b27a48"/><stop offset=".53" stop-color="#fff0c2"/>
        <stop offset=".8" stop-color="#b4804e"/><stop offset="1" stop-color="#ffe9a6"/>
      </linearGradient>
      <radialGradient id="fan-halo">
        <stop stop-color="#fff3d9" stop-opacity=".85"/><stop offset="1" stop-color="#fff0d3" stop-opacity="0"/>
      </radialGradient>
      <g id="fan-leaf">
        <path fill="#db5742" d="M0 0-18-4-11-7-18-19-6-13 0-34 5-14 17-21 12-8 20-6 1 1 4 11Z"/>
        <path fill="#ffad60" d="M0 0 0-34 5-14 17-21 2-5 20-6Z"/>
      </g>
      <g id="fan-cloud" stroke="#ffdda1" stroke-linecap="round">
        <path d="M0 0h61q8 0 8-5t-8-5H42q-8 0-8-5t8-5h104M108-14h75M26 6h83M113 6h12"/>
        <path stroke-width="3" d="M76-6h76M0 6h13"/>
      </g>
    </defs>
    <g stroke="#d4a36d" fill="#291626">
      ${angles.map(a => `<path transform="rotate(${a} 440 438)" d="M438 306h4l2 135-4 10-4-10Z"/>`).join('')}
    </g>
    <g clip-path="url(#fan-face)">
      <path fill="url(#fan-sky)" d="M0 0h880v470H0z"/>
      <circle fill="url(#fan-halo)" cx="311" cy="104" r="100"/>
      <circle fill="#fff1c9" cx="311" cy="104" r="32"/>
      <path fill="#ead9ba" opacity=".23" d="M0 278 119 192 149 202 194 164 215 176 260 140 328 187 387 172 481 230 670 142 735 192 768 180 880 246V381H0Z"/>
      <path fill="#211e3e" opacity=".72" d="M0 295 116 206 177 220 215 199 322 271 470 266 539 281 677 182 718 202 778 177 880 255V390H0Z"/>
      <path fill="#141831" d="M0 245 72 253 114 234 198 289 261 268 329 306 429 299 584 301 648 268 699 262 787 213 880 243V410H0Z"/>
      <g opacity=".75">
        <use href="#fan-cloud" transform="translate(166 141) scale(.95)"/>
        <use href="#fan-cloud" transform="translate(547 125) scale(.82)"/>
        <use href="#fan-cloud" transform="translate(116 295) scale(.9)"/>
        <use href="#fan-cloud" transform="translate(613 303)"/>
      </g>
      <g stroke="#210f22" stroke-linecap="round">
        <path stroke-width="6" d="m803 206-80-22-21-33-45-13-23-35"/>
        <path stroke-width="3" d="m731 189-49-10-18 8-33-8m71-28-24-28-28-8"/>
      </g>
      ${maple(719,192,1.3,48)} ${maple(735,181,1,-12)} ${maple(687,145,1.4,48)}
      ${maple(663,185,.78,-60)} ${maple(637,112,.96,54)} ${maple(610,116,.55,-37)}
      ${maple(679,231,.69,129)} ${maple(222,258,.69,-30)} ${maple(177,212,.53,-96)}
      ${angles.slice(1).map((a,i) => `<polygon points="440,438 ${point(a-6.5,416)} ${point(a,416)}"
        fill="${i%2 ? '#fff0d1' : '#090724'}" opacity="${i%2 ? .07 : .15}"/>`).join('')}
      ${angles.map(a => `<path d="M440 438L${point(a,416)}" stroke="#ffeeb5" opacity=".15"/>`).join('')}
    </g>
    <g stroke="url(#fan-gold)" stroke-linejoin="round">
      <polygon points="${paper}" stroke-width="3"/>
      <polyline points="${arc(406)}"/>
      <polyline points="${arc(402)}" stroke-width="2"/>
      <polyline points="${arc(126)}"/>
      ${[-78,78].map(a => `<path transform="rotate(${a} 440 438)" fill="#551f28" stroke-width="2"
        d="M434 14h12l-2 432h-8Z"/>`).join('')}
    </g>
    <g fill="#f9db97">
      ${angles.slice(1,-1).map(a => `<path transform="translate(${point(a,393)})" d="M0-4 3 0 0 4-3 0Z"/>`).join('')}
      <path stroke="#de4c37" stroke-width="3" d="M440 447v18"/>
      <path fill="#cf3e37" d="M440 458Q432 466 430 493l8-5 2-16 2 19 8 3Q447 466 440 458"/>
      <circle cx="440" cy="438" r="11" fill="#902931" stroke="#ebbb75" stroke-width="3"/>
      <circle cx="440" cy="438" r="4"/>
      <circle cx="440" cy="460" r="4"/>
    </g>
  </svg>`;
}
