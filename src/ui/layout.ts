import { FIELD_H, FIELD_W } from '../core/world';

/** 只改变显示比例。上下预留细框和选牌高度，较窄的窗口先给两侧文字留位。 */
export function computeLayout(vw = window.innerWidth, vh = window.innerHeight) {
  const compact = vw < vh;
  const uiScale = Math.min(1.65, vh / 900, vw / 1080);
  const sideMin = compact ? 0 : Math.min(vw * .21, Math.max(174, 220 * uiScale));
  const top = Math.round(vh * (compact ? .21 : .015));
  const fieldH = Math.floor(Math.min(vh - top - vh * .125, (vw - 2 * sideMin) * FIELD_H / FIELD_W));
  const scale = fieldH / FIELD_H;
  const fieldW = Math.round(FIELD_W * scale);
  const fieldX = Math.round((vw - fieldW) / 2);
  const fieldY = top + Math.floor((vh * .875 - top - fieldH) / 2);
  return { vw, vh, fieldX, fieldY, fieldW, fieldH, scale, uiScale };
}
