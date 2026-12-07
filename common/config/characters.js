// 角色配置表
// 属性（hp / atk / agility / speed / energy / energyRegen）上限为 ATTR_MAX
// agility 敏捷：每时刻增加的行动点；speed 速度：每次移动距离 = speed / 2
// skills 为默认装备的 4 个技能，需满足技能的属性要求；后续由整备界面从技能库替换
// trait 特性：damageUp + match（element / category / skillId 全部满足时增伤）或 guardUp（格挡减伤加成）

export const ATTR_MAX = 100

export const ATTR_NAMES = {
	hp: '生命',
	atk: '攻击',
	agility: '敏捷',
	speed: '速度',
	energy: '精力',
	energyRegen: '精力回复'
}

export default {
	swordsman: {
		id: 'swordsman', name: '剑士', desc: '均衡，偶尔用魔法',
		hp: 80, atk: 12, agility: 40, speed: 40, energy: 40, energyRegen: 1,
		trait: { name: '剑术', desc: '物理技能伤害 +10%', damageUp: 0.1, match: { category: 'physical' } },
		skills: ['strike', 'guard', 'heavy', 'fireball']
	},
	assassin: {
		id: 'assassin', name: '刺客', desc: '出手快、脆',
		hp: 55, atk: 15, agility: 60, speed: 60, energy: 20, energyRegen: 1,
		trait: { name: '锋刃', desc: '快刺伤害 +30%', damageUp: 0.3, match: { skillId: 'stab' } },
		skills: ['stab', 'strike', 'warcry', 'haste']
	},
	knight: {
		id: 'knight', name: '骑士', desc: '出手慢、耐打',
		hp: 100, atk: 10, agility: 30, speed: 25, energy: 20, energyRegen: 1,
		trait: { name: '铁壁', desc: '格挡减伤 +20%', guardUp: 0.2 },
		skills: ['strike', 'guard', 'heavy', 'bandage']
	},
	mage: {
		id: 'mage', name: '法师', desc: '依赖魔法技能',
		hp: 60, atk: 10, agility: 30, speed: 30, energy: 100, energyRegen: 3,
		trait: { name: '冰之心', desc: '冰元素技能威力 +20%', damageUp: 0.2, match: { element: 'ice' } },
		skills: ['fireball', 'icicle', 'heal', 'strike']
	}
}

// 角色是否满足技能的属性要求，返回未达标的项 [{ attr, need, have }]
export function unmetRequirements(character, skillDef) {
	return Object.entries(skillDef.require || {})
		.filter(([attr, need]) => character[attr] < need)
		.map(([attr, need]) => ({ attr, need, have: character[attr] }))
}
