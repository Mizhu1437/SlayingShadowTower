// 图鉴、商店、手牌共用一个资源入口。九种符使用可缩放的几何纹章。
const seals: Record<string, [string, string]> = {
  a_scatter: ['#f4a4d0', 'M50 50Q30 38 50 14Q70 38 50 50Q62 30 86 50Q62 70 50 50Q70 62 50 86Q30 62 50 50Q38 70 14 50Q38 30 50 50Z'],
  a_lance: ['#9fe9ff', 'M26 76L59 30L59 23L84 14L74 39L68 39L26 76L42 53L34 47L53 54L47 63Z'],
  a_bulwark: ['#90c6ff', 'M50 16L78 29L75 58L50 84L25 58L22 29ZM50 25V72L33 54L31 36Z'],
  a_channel: ['#8af0d4', 'M50 12L65 46L50 62L35 46ZM24 39L28 62L50 80L72 62L76 39L64 61L50 68L36 61Z'],
  a_insight: ['#cfb4ff', 'M12 50Q50 9 88 50Q50 91 12 50ZM50 34L61 50L50 66L39 50Z'],
  a_mend: ['#f4bdad', 'M42 18H58V42H82V58H58V82H42V58H18V42H42Z'],
  a_curse: ['#cd9dfa', 'M50 15L74 57L50 85L26 57ZM50 85L74 43L50 15L26 43Z'],
  a_ember: ['#ffa879', 'M52 12Q84 46 64 56L76 40Q89 73 50 85Q14 80 27 36L39 55Q34 39 52 12ZM50 48L42 67L50 78L59 67Z'],
  a_lastword: ['#ff8194', 'M18 25L44 45L50 15L56 45L82 25L62 60L50 86L38 60ZM50 51L56 59L50 75L44 59Z'],
};

const glyphs = new Map<string, string>();
export function cardArt(id: string): string {
  const key = id.replace(/_\d+$/, '');
  const seal = seals[key];
  if (!seal) return `./art/cards/${key}.png`;
  const cached = glyphs.get(key);
  if (cached) return cached;
  const [color, path] = seal;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <defs>
      <radialGradient id="a"><stop stop-color="${color}" stop-opacity=".4"/><stop offset="1" stop-color="#0a0c1e"/></radialGradient>
      <linearGradient id="b" x2=".8" y2="1"><stop stop-color="white"/><stop offset=".65" stop-color="${color}"/><stop offset="1" stop-color="#fff2cc"/></linearGradient>
    </defs>
    <rect width="100" height="100" fill="#090b19"/><rect width="100" height="100" fill="url(#a)"/>
    <g fill="none" stroke="${color}" stroke-width=".45" opacity=".65">
      <circle cx="50" cy="50" r="38"/><circle cx="50" cy="50" r="40" stroke-dasharray="1 3"/>
      <path d="M50 5L95 50L50 95L5 50Z" opacity=".5"/>
    </g>
    <path d="${path}" fill="url(#b)" fill-rule="evenodd" stroke="white" stroke-width=".55"/>
    <path d="M50 45L51 49L55 50L51 51L50 55L49 51L45 50L49 49Z" fill="white"/>
  </svg>`;
  const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  glyphs.set(key, url);
  return url;
}
