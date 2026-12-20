/**
 * 机体（自机角色）。
 *
 * 设计意图：东方正作的机体选择不是"换个皮肤"，而是**换一套打法**。
 * 本作的自机火力全部来自卡牌，所以机体差异必须落在
 * 「初始卡组 + 自机运动参数」上，而不是射击方式。
 *
 * 三套试验参数共用现有立绘与初始牌组，独立配置移动和直接伤害。
 */

import type { PlayerConfig } from './player';
import type { CardDef } from './cards/def';
import { STARTER_CARDS } from './cards/library';

export interface ShotType {
  id: string;
  /** 显示名 */
  name: string;
  /** 一句话说明这套卡组的打法 */
  desc: string;
}

export interface CharacterDef {
  id: string;
  /** 显示名 */
  name: string;
  /** 英文名，用于标题排版 */
  nameEn: string;
  /** 称号（东方正作那种一句描述） */
  title: string;
  /** 简介：两三行，说明这个机体怎么玩 */
  bio: string;

  /** 自机运动参数 */
  player: PlayerConfig;
  damageMul: number;
  accent: string;

  /** 初始卡组 */
  deck: CardDef[];

  /** 可选的射击类型（本作中对应不同的初始卡组配比） */
  shotTypes: ShotType[];
}

/**
 * 按用户设计文档（大作业安排.md）：藤原妹红
 * 4 张符击 + 3 张防御 + 1 张凤翼天翔 = 8 张
 */
export const CHARACTERS: CharacterDef[] = [
  {
    id: 'mokou',
    damageMul: 1,
    accent: '#ffad92',
    name: '藤原妹红',
    nameEn: 'Fujiwara no Mokou',
    title: '不死之烟，蓬莱之人',
    bio:
      '不会死的蓬莱人。以符札为火力，靠"不死"硬吃伤害换输出窗口。\n' +
      '初始卡组偏进攻：符击数量多，防御够用但不宽裕。\n' +
      '适合喜欢正面压制、用走位换取输出时间的玩家。',
    player: {
      hitRadius: 2.4,
      speedHigh: 300,
      speedLow: 130,
      invulnTime: 2.0,
      lives: 3,
    },
    deck: STARTER_CARDS.map((c) => ({ ...c })),
    shotTypes: [
      {
        id: 'a',
        name: '符札型',
        desc: '符击 4 · 防御 3 · 凤翼天翔 1 —— 均衡偏攻',
      },
    ],
  },
];

function prototype(id: string, name: string, title: string, bio: string, accent: string,
  speedHigh: number, speedLow: number, hitRadius: number, damageMul: number): CharacterDef {
  return {
    id, name, title, bio, accent, damageMul, nameEn: id.toUpperCase(),
    player: { ...CHARACTERS[0]!.player, speedHigh, speedLow, hitRadius },
    deck: STARTER_CARDS.map(card => ({ ...card })),
    shotTypes: CHARACTERS[0]!.shotTypes,
  };
}

CHARACTERS.push(
  prototype('type-a', '轻羽型', '试验机 · 甲', '较小的判定范围，便于低速穿过弹隙。', '#9fe6db', 280, 105, 2, 0.92),
  prototype('type-b', '流星型', '试验机 · 乙', '高速横移，攻击更强。注意提前减速。', '#f8cf80', 355, 155, 3, 1.12),
  prototype('type-c', '霜刃型', '试验机 · 丙', '高速与低速落差较大，适合精细修正位置。', '#b8b3ff', 320, 90, 2.6, 1.04),
);

export const DEFAULT_CHARACTER: CharacterDef = CHARACTERS[0]!;

export function getCharacter(id: string): CharacterDef {
  return CHARACTERS.find((c) => c.id === id) ?? DEFAULT_CHARACTER;
}
