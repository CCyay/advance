// 敌人配置表（不受角色属性上限限制）
// ai.pattern 按顺序循环选择技能，精力不足时改用 ai.fallback；超出射程时接近
// ai.keepAway 距离小于该值时优先后退（远程敌人）

export default {
	slime: {
		id: 'slime', name: '史莱姆', desc: '只会撞击',
		hp: 30, atk: 6, agility: 30, speed: 30, energy: 0, energyRegen: 0,
		skills: ['bump'],
		ai: { pattern: ['bump'] }
	},
	goblin: {
		id: 'goblin', name: '哥布林', desc: '连续快刺',
		hp: 40, atk: 4, agility: 60, speed: 50, energy: 0, energyRegen: 0,
		skills: ['stab'],
		ai: { pattern: ['stab'] }
	},
	golem: {
		id: 'golem', name: '石像', desc: '出手慢，伤害极高',
		hp: 100, atk: 10, agility: 20, speed: 15, energy: 0, energyRegen: 0,
		skills: ['heavy'],
		ai: { pattern: ['heavy'] }
	},
	wizard: {
		id: 'wizard', name: '巫师', desc: '保持距离放火球，精力耗尽后近身普攻',
		hp: 50, atk: 8, agility: 40, speed: 30, energy: 60, energyRegen: 2,
		skills: ['warcry', 'fireball', 'strike'],
		ai: { pattern: ['warcry', 'fireball', 'fireball'], fallback: 'strike', keepAway: 40 }
	}
}
