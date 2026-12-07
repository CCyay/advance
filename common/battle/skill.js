// 技能等级与熟练度
// 熟练度 = 技能累计施展次数，跟随技能，所有角色共享

// 各等级所需累计施展次数：Lv1 0 次、Lv2 10 次 ……
export const DEFAULT_THRESHOLDS = [0, 10, 30, 70, 150]

export function maxLevelOf(def) {
	const thresholds = def.thresholds || DEFAULT_THRESHOLDS
	return Math.min(thresholds.length, (def.levels || []).length + 1)
}

export function levelForCasts(def, casts) {
	const thresholds = def.thresholds || DEFAULT_THRESHOLDS
	const maxLevel = maxLevelOf(def)
	let level = 1
	while (level < maxLevel && casts >= thresholds[level]) level++
	return level
}

// 下一级所需累计施展次数，已满级返回 null
export function nextThreshold(def, casts) {
	const level = levelForCasts(def, casts)
	if (level >= maxLevelOf(def)) return null
	return (def.thresholds || DEFAULT_THRESHOLDS)[level]
}

// 把基础字段和 Lv2 ~ 指定等级的覆盖字段合并成该等级的技能数据
export function resolveSkill(def, level = 1) {
	const { levels = [], thresholds, ...base } = def
	const skill = { ...base, cost: base.cost || 0 }
	const lv = Math.max(1, Math.min(level, maxLevelOf(def)))
	for (let i = 0; i < lv - 1; i++) Object.assign(skill, levels[i])
	skill.level = lv
	skill.maxLevel = maxLevelOf(def)
	return skill
}

// 战斗结算：累计本场施展次数，返回新的熟练度和升级列表
export function settleProficiency(progress, castCounts, skillDefs) {
	const next = { ...progress }
	const levelUps = []
	for (const [id, count] of Object.entries(castCounts)) {
		const def = skillDefs[id]
		const before = next[id] || 0
		const after = before + count
		next[id] = after
		const from = levelForCasts(def, before)
		const to = levelForCasts(def, after)
		if (to > from) levelUps.push({ skillId: id, name: def.name, from, to })
	}
	return { progress: next, levelUps }
}
