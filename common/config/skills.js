// 技能配置表
//
// 技能在行动时立即生效，每次使用消耗 100 行动点（见 common/battle/engine.js）
//
// 字段说明：
//   category  physical 物理 / magic 魔法
//   element   none 无 / fire 火 / ice 冰，配合角色特性
//   target    enemy 对敌方 / self 对自己
//   range     射程（target 为 enemy 时），超出不能使用
//   cost      精力消耗
//   require   掌握所需的角色属性 { hp, atk, agility, speed, energy, energyRegen }
//   power     伤害倍率（有此字段即造成伤害）
//   apRefund  使用后返还的行动点
//   exposed   使用后自身露出破绽：下次受到的伤害增加该比例，受到一次攻击后解除
//   guard     格挡减伤比例，受到一次攻击后解除
//   dmgUp / dmgUpCasts   接下来 dmgUpCasts 次伤害技能增伤 dmgUp
//   speedUp / duration   敏捷提升，持续 duration 时刻
//   weaken / duration    目标造成的伤害降低 weaken，持续 duration 时刻
//   apDown    目标行动点降低
//   heal      恢复最大生命的比例
//   levels    Lv2 起每一级在上一级基础上覆盖的字段，最高等级 = levels.length + 1
//   thresholds  可选，各等级所需累计施展次数，默认见 common/battle/skill.js

export default {
	stab: {
		id: 'stab', name: '快刺', category: 'physical', element: 'none', target: 'enemy',
		range: 10, power: 0.6, apRefund: 30, require: { agility: 40 },
		levels: [{ power: 0.65 }, { power: 0.7, apRefund: 35 }, { power: 0.75 }, { power: 0.8, apRefund: 40 }]
	},
	strike: {
		id: 'strike', name: '斩击', category: 'physical', element: 'none', target: 'enemy',
		range: 10, power: 1.0,
		levels: [{ power: 1.1 }, { power: 1.2 }, { power: 1.3 }, { power: 1.45 }]
	},
	heavy: {
		id: 'heavy', name: '重击', category: 'physical', element: 'none', target: 'enemy',
		range: 10, power: 1.6, exposed: 0.3, require: { atk: 10 },
		levels: [{ power: 1.75 }, { power: 1.9, exposed: 0.25 }, { power: 2.05 }, { power: 2.2, exposed: 0.2 }]
	},
	guard: {
		id: 'guard', name: '格挡', category: 'physical', element: 'none', target: 'self',
		guard: 0.5, require: { hp: 60 },
		levels: [{ guard: 0.55 }, { guard: 0.6 }, { guard: 0.65 }, { guard: 0.7 }]
	},
	warcry: {
		id: 'warcry', name: '战吼', category: 'physical', element: 'none', target: 'self',
		dmgUp: 0.3, dmgUpCasts: 3, require: { atk: 12 },
		levels: [{ dmgUp: 0.35 }, { dmgUp: 0.4 }, { dmgUp: 0.45 }, { dmgUp: 0.5, dmgUpCasts: 4 }]
	},
	bandage: {
		id: 'bandage', name: '包扎', category: 'physical', element: 'none', target: 'self',
		heal: 0.15,
		levels: [{ heal: 0.18 }, { heal: 0.21 }, { heal: 0.24 }, { heal: 0.27 }]
	},
	bump: {
		id: 'bump', name: '撞击', category: 'physical', element: 'none', target: 'enemy',
		range: 10, power: 1.0,
		levels: []
	},
	fireball: {
		id: 'fireball', name: '火球', category: 'magic', element: 'fire', target: 'enemy',
		range: 60, cost: 30, power: 1.6, require: { energy: 40 },
		levels: [{ power: 1.75 }, { power: 1.9, cost: 27 }, { power: 2.05 }, { power: 2.2, cost: 24 }]
	},
	icicle: {
		id: 'icicle', name: '冰锥', category: 'magic', element: 'ice', target: 'enemy',
		range: 50, cost: 25, power: 0.8, apDown: 50, require: { energy: 50 },
		levels: [{ power: 0.9 }, { power: 1.0, apDown: 60 }, { power: 1.1 }, { power: 1.2, apDown: 70 }]
	},
	haste: {
		id: 'haste', name: '疾风', category: 'magic', element: 'none', target: 'self',
		cost: 20, speedUp: 20, duration: 10, require: { agility: 50 },
		levels: [{ duration: 12 }, { duration: 14, cost: 18 }, { duration: 16 }, { speedUp: 30, cost: 16 }]
	},
	weaken: {
		id: 'weaken', name: '虚弱', category: 'magic', element: 'none', target: 'enemy',
		range: 40, cost: 20, weaken: 0.3, duration: 10, require: { energy: 40 },
		levels: [{ weaken: 0.33 }, { weaken: 0.36, cost: 18 }, { weaken: 0.4 }, { weaken: 0.45, cost: 16 }]
	},
	heal: {
		id: 'heal', name: '治愈术', category: 'magic', element: 'none', target: 'self',
		cost: 35, heal: 0.3, require: { energy: 60 },
		levels: [{ heal: 0.33 }, { heal: 0.36, cost: 32 }, { heal: 0.4 }, { heal: 0.45, cost: 28 }]
	}
}
