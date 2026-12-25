/** 余额、标价和赠礼使用同一图案，避免在初见时透露来源。 */
export const coinIcon = '<span class="coin-mark" role="img" aria-label="金额"></span>';

/** 只展开约定的图标，卡牌文本其余部分始终按纯文本显示。 */
export function cardText(text = ''): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('◉', coinIcon);
}
