import type { WaveKind } from './types';

/** 实体撤离，幻形破碎。第三幕道中的撤离动作为向上飞跃。 */
export type Origin = 'mirage' | 'visitor' | 'leaper';

export function originOf(act: number, kind: WaveKind): Origin {
  if (act === 2 && kind === 'midboss') return 'leaper';
  if (kind === 'boss' && act !== 1) return 'visitor';
  return 'mirage';
}

// 按原关底的基础掉落额发放，不额外补偿道中。赠礼不参与击破计数。
export const FAREWELL_GIFT = 300;
