export const defaults = {
  up: 'w', down: 's', left: 'a', right: 'd', focus: 'shift',
  z: 'z', x: 'x', c: 'c', q: 'q', e: 'e', tab: 'tab',
};
export type Action = keyof typeof defaults;
export const actionNames: Record<Action, string> = {
  up: '上移', down: '下移', left: '左移', right: '右移', focus: '低速',
  z: '出牌', x: '符卡', c: '切牌', q: '弃牌堆', e: '抽牌堆', tab: '卡组总览',
};
export const actions = Object.keys(defaults) as Action[];
export const sizes = [0, 720, 900, 1080, 1440];
export const allowed = (k: string) => /^(?:[a-ln-z0-9]|shift|tab| |[,./;'[\]\\-])$/.test(k);
const storeKey = 'tower.options.1';
export const prefs = { sound: 70, music: 35, height: 0, muted: false, keys: { ...defaults } };
try {
  const saved = JSON.parse(localStorage.getItem(storeKey) ?? '{}');
  for (const key of ['sound', 'music'] as const) {
    if (Number.isInteger(saved[key]) && saved[key] >= 0 && saved[key] <= 100) prefs[key] = saved[key];
  }
  prefs.muted = saved.muted === true;
  if (sizes.includes(saved.height)) prefs.height = saved.height;
  const keys = actions.map(k => saved.keys?.[k]);
  if (keys.every(k => typeof k === 'string' && allowed(k)) && new Set(keys).size === actions.length)
    actions.forEach(k => prefs.keys[k] = saved.keys[k]);
} catch { /* 禁用本地存储时使用本次会话的设置。 */ }

export function savePrefs() {
  try { localStorage.setItem(storeKey, JSON.stringify(prefs)); } catch { /* 会话内仍生效 */ }
  window.dispatchEvent(new Event('tower-options'));
}
export function keyLabel(a: Action) {
  const k = prefs.keys[a];
  return k === ' ' ? 'Space' : k === 'tab' ? 'Tab' : k === 'shift' ? 'Shift' : k.toUpperCase();
}
export function actionOf(key: string) {
  const k = key.toLowerCase();
  return actions.find(a => prefs.keys[a] === k);
}
