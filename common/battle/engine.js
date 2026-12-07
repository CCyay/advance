// 战斗引擎：纯逻辑，不依赖界面和 uni API
//
// 规则见 docs/game-design.md 第 5、9 节：
// - 时间以时刻（计时）推进；每个时刻所有单位行动点 + 敏捷
// - 行动点 ≥ 100 时行动一次：使用技能（立即生效）或移动（接近 / 远离 / 不动），扣除 100
// - 同一时刻多个单位可行动：行动点多的先行动，相同时玩家先行动
// - 轮到玩家行动时暂停，等待玩家选择
// - 每个时刻结束时：精力回复、持续类状态剩余时间 -1
// - 攻击技能有射程，超出射程不能使用；遇敌时距离为 100，也是最大距离
//
// 单位统一放在 battle.units 中，用 side 区分阵营；所有单位站在同一条直线上（pos 0 ~ 100），
// 距离 = 位置差。目前每场只有 1 个敌人，后续加入多个敌人时无需改动数据结构。

import { resolveSkill, levelForCasts } from './skill.js'

export const SIDE_HERO = 'hero'
export const SIDE_ENEMY = 'enemy'

// 战斗状态
export const STATUS_SELECT = 'select' // 轮到玩家行动
export const STATUS_RUNNING = 'running'
export const STATUS_WIN = 'win'
export const STATUS_LOSE = 'lose'

export const ACTION_COST = 100 // 每次行动消耗的行动点
export const MAX_DISTANCE = 100 // 遇敌距离，也是战场长度

export const MOVE_APPROACH = 'approach'
export const MOVE_RETREAT = 'retreat'
export const MOVE_STAY = 'stay'

// 单次推进的时刻上限，防止配置错误导致死循环
const MAX_TICKS_PER_RUN = 1000

/**
 * 创建战斗。创建后调用 run() 推进到玩家第一次行动
 * @param {object} options
 * @param {object[]} options.heroes   角色配置（含 skills 技能栏、trait 特性）
 * @param {object[]} options.enemies  敌人配置
 * @param {object}   options.skillDefs 技能配置表
 * @param {object}   [options.progress] 技能熟练度 { skillId: 累计施展次数 }，决定玩家技能等级
 */
export function createBattle({ heroes, enemies, skillDefs, progress = {} }) {
	const battle = {
		tick: 0,
		midTick: false, // 本时刻的行动点已增加、行动尚未结算完
		status: STATUS_RUNNING,
		units: [],
		castCounts: {} // 本场玩家各技能施展次数，结算熟练度用
	}
	heroes.forEach((def, i) => {
		battle.units.push(createUnit(def, SIDE_HERO, i, 0, id => resolveSkill(skillDefs[id], levelForCasts(skillDefs[id], progress[id] || 0))))
	})
	enemies.forEach((def, i) => {
		battle.units.push(createUnit(def, SIDE_ENEMY, i, MAX_DISTANCE, id => resolveSkill(skillDefs[id], 1)))
	})
	return battle
}

function createUnit(def, side, index, pos, skillOf) {
	return {
		id: `${side}-${index}`,
		defId: def.id,
		name: def.name,
		side,
		maxHp: def.hp,
		hp: def.hp,
		atk: def.atk,
		agility: def.agility,
		speed: def.speed,
		maxEnergy: def.energy,
		energy: def.energy,
		energyRegen: def.energyRegen,
		trait: def.trait || null,
		skills: def.skills.map(skillOf),
		ai: def.ai || null,
		aiCursor: 0,
		ap: 0, // 行动点
		pos,
		statuses: [] // { type, value, ticks?, casts? }
	}
}

// ---------- 查询 ----------

export function getHero(battle) {
	return battle.units.find(u => u.side === SIDE_HERO)
}

export function getEnemies(battle) {
	return battle.units.filter(u => u.side === SIDE_ENEMY)
}

export function isAlive(unit) {
	return unit.hp > 0
}

export function isOver(battle) {
	return battle.status === STATUS_WIN || battle.status === STATUS_LOSE
}

export function currentAgility(unit) {
	return unit.agility + sumStatus(unit, 'speedUp')
}

export function hasStatus(unit, type) {
	return unit.statuses.some(s => s.type === type)
}

export function distanceBetween(a, b) {
	return Math.abs(a.pos - b.pos)
}

// 每次移动的距离
export function moveStep(unit) {
	return Math.floor(unit.speed / 2)
}

// 还要几个时刻才能行动（本时刻已可行动为 0）
export function ticksToAction(unit) {
	if (unit.ap >= ACTION_COST) return 0
	return Math.ceil((ACTION_COST - unit.ap) / currentAgility(unit))
}

function foesOf(battle, unit) {
	return battle.units.filter(u => u.side !== unit.side && isAlive(u))
}

// 目标：指定目标存活则用指定目标，否则取第一个存活的敌对单位
function resolveFoe(battle, unit, targetId) {
	const foes = foesOf(battle, unit)
	return foes.find(u => u.id === targetId) || foes[0]
}

// 技能能否对目标使用：精力、射程、格挡不可重复
function canUseSkill(unit, skill, target) {
	if (unit.energy < skill.cost) return false
	if (skill.guard && hasStatus(unit, 'guard')) return false
	if (skill.target === 'enemy' && distanceBetween(unit, target) > skill.range) return false
	return true
}

// 移动后的位置：接近不越过目标，远离不越过战场边界
function movedPos(unit, target, dir) {
	const toward = Math.sign(target.pos - unit.pos) || (unit.side === SIDE_HERO ? 1 : -1)
	if (dir === MOVE_APPROACH) {
		return unit.pos + toward * Math.min(moveStep(unit), distanceBetween(unit, target))
	}
	if (dir === MOVE_RETREAT) {
		return Math.max(0, Math.min(MAX_DISTANCE, unit.pos - toward * moveStep(unit)))
	}
	return unit.pos
}

/**
 * 玩家当前可选的行动
 * @returns {{ skills: object[], moves: object[] }}
 */
export function getActions(battle, targetId) {
	const hero = getHero(battle)
	const target = resolveFoe(battle, hero, targetId)
	const selecting = battle.status === STATUS_SELECT
	const distance = target ? distanceBetween(hero, target) : 0
	return {
		distance,
		skills: hero.skills.map(skill => ({
			skill,
			inRange: skill.target !== 'enemy' || distance <= skill.range,
			usable: selecting && !!target && canUseSkill(hero, skill, target)
		})),
		moves: [MOVE_APPROACH, MOVE_RETREAT, MOVE_STAY].map(dir => ({
			dir,
			usable: selecting && !!target && (dir === MOVE_STAY || movedPos(hero, target, dir) !== hero.pos)
		}))
	}
}

// 单位状态快照，供界面展示和逐帧回放
export function snapshot(battle) {
	return battle.units.map(u => ({
		id: u.id,
		name: u.name,
		side: u.side,
		hp: u.hp,
		maxHp: u.maxHp,
		energy: u.energy,
		maxEnergy: u.maxEnergy,
		energyRegen: u.energyRegen,
		agility: currentAgility(u),
		speed: u.speed,
		ap: u.ap,
		pos: u.pos,
		trait: u.trait,
		nextAction: ticksToAction(u),
		intent: u.side === SIDE_ENEMY && isAlive(u) ? describeIntent(battle, u) : null,
		statuses: u.statuses.map(s => ({ ...s }))
	}))
}

// ---------- 操作 ----------

/**
 * 推进时间，直到轮到玩家行动或战斗结束
 * @returns {object[]} 帧列表 { tick, events, units }：每个时刻结束一帧，轮到玩家时一帧
 */
export function run(battle, events = []) {
	if (battle.status !== STATUS_RUNNING) throw new Error('当前不能推进')
	const frames = []
	for (let i = 0; i < MAX_TICKS_PER_RUN; i++) {
		if (!battle.midTick) {
			battle.tick++
			battle.midTick = true
			for (const u of battle.units.filter(isAlive)) u.ap += currentAgility(u)
		}

		let actor
		while (!isOver(battle) && (actor = nextActor(battle))) {
			if (actor.side === SIDE_HERO) {
				battle.status = STATUS_SELECT
				frames.push(frame(battle, events))
				return frames
			}
			enemyAct(battle, actor, events)
		}

		if (!isOver(battle)) endTick(battle)
		battle.midTick = false
		frames.push(frame(battle, events))
		events = []
		if (isOver(battle)) return frames
	}
	throw new Error('战斗推进超出时刻上限')
}

/**
 * 玩家行动，然后继续推进到下一次轮到玩家或战斗结束
 * @param {object} action { type: 'skill', skillId, targetId? } 或 { type: 'move', dir, targetId? }
 */
export function act(battle, action) {
	if (battle.status !== STATUS_SELECT) throw new Error('当前不能行动')
	const hero = getHero(battle)
	const { skills, moves } = getActions(battle, action.targetId)
	const events = []
	if (action.type === 'skill') {
		const option = skills.find(o => o.skill.id === action.skillId)
		if (!option) throw new Error(`技能不在技能栏中：${action.skillId}`)
		if (!option.usable) throw new Error(`当前不能使用：${option.skill.name}`)
		useSkill(battle, hero, option.skill, action.targetId, events)
	} else if (action.type === 'move') {
		const option = moves.find(o => o.dir === action.dir)
		if (!option || !option.usable) throw new Error(`当前不能移动：${action.dir}`)
		move(battle, hero, action.dir, action.targetId, events)
	} else {
		throw new Error(`未知行动：${action.type}`)
	}
	if (isOver(battle)) return [frame(battle, events)]
	battle.status = STATUS_RUNNING
	return run(battle, events)
}

// ---------- 推进 ----------

function frame(battle, events) {
	return { tick: battle.tick, events, units: snapshot(battle) }
}

// 本时刻下一个行动的单位：行动点多的先，相同时玩家先，再按出场顺序
function nextActor(battle) {
	return battle.units
		.filter(u => isAlive(u) && u.ap >= ACTION_COST)
		.sort((a, b) =>
			b.ap - a.ap ||
			sideOrder(a) - sideOrder(b) ||
			battle.units.indexOf(a) - battle.units.indexOf(b))[0]
}

function sideOrder(unit) {
	return unit.side === SIDE_HERO ? 0 : 1
}

function endTick(battle) {
	for (const u of battle.units.filter(isAlive)) {
		u.energy = Math.min(u.maxEnergy, u.energy + u.energyRegen)
		u.statuses = u.statuses.filter(s => s.ticks === undefined || --s.ticks > 0)
	}
}

function checkEnd(battle) {
	if (!battle.units.some(u => u.side === SIDE_HERO && isAlive(u))) {
		battle.status = STATUS_LOSE
	} else if (!battle.units.some(u => u.side === SIDE_ENEMY && isAlive(u))) {
		battle.status = STATUS_WIN
	}
}

// ---------- 行动 ----------

function move(battle, unit, dir, targetId, events) {
	unit.ap -= ACTION_COST
	const target = resolveFoe(battle, unit, targetId)
	const from = unit.pos
	unit.pos = movedPos(unit, target, dir)
	events.push({ type: 'move', tick: battle.tick, unitId: unit.id, dir, from, to: unit.pos, distance: distanceBetween(unit, target) })
}

function useSkill(battle, actor, skill, targetId, events) {
	actor.ap -= ACTION_COST
	actor.energy -= skill.cost
	const target = skill.target === 'self' ? actor : resolveFoe(battle, actor, targetId)
	events.push({ type: 'cast', tick: battle.tick, actorId: actor.id, skillId: skill.id, skillName: skill.name, targetId: target.id })
	if (actor.side === SIDE_HERO) {
		battle.castCounts[skill.id] = (battle.castCounts[skill.id] || 0) + 1
	}

	if (skill.power) {
		const guarded = hasStatus(target, 'guard')
		const amount = computeDamage(actor, target, skill)
		target.hp = Math.max(0, target.hp - amount)
		events.push({ type: 'damage', tick: battle.tick, sourceId: actor.id, targetId: target.id, amount, guarded })
		consumeDmgUp(actor)
		// 格挡、破绽在受到一次攻击后解除
		if (guarded) {
			removeStatus(target, 'guard')
			events.push({ type: 'guardBreak', tick: battle.tick, targetId: target.id })
		}
		removeStatus(target, 'exposed')
		if (!isAlive(target)) events.push({ type: 'defeat', tick: battle.tick, targetId: target.id })
	}
	if (skill.apDown && isAlive(target)) {
		target.ap -= skill.apDown
		events.push({ type: 'apDown', tick: battle.tick, targetId: target.id, amount: skill.apDown })
	}
	if (skill.weaken && isAlive(target)) {
		addStatus(battle, target, { type: 'weaken', value: skill.weaken, ticks: skill.duration }, events)
	}
	if (skill.guard) addStatus(battle, actor, { type: 'guard', value: skill.guard + traitGuardUp(actor) }, events)
	if (skill.exposed) addStatus(battle, actor, { type: 'exposed', value: skill.exposed }, events)
	if (skill.dmgUp) addStatus(battle, actor, { type: 'dmgUp', value: skill.dmgUp, casts: skill.dmgUpCasts }, events)
	if (skill.speedUp) addStatus(battle, actor, { type: 'speedUp', value: skill.speedUp, ticks: skill.duration }, events)
	if (skill.apRefund) actor.ap += skill.apRefund
	if (skill.heal) {
		const amount = Math.min(actor.maxHp - actor.hp, Math.round(actor.maxHp * skill.heal))
		actor.hp += amount
		events.push({ type: 'heal', tick: battle.tick, targetId: actor.id, amount })
	}

	checkEnd(battle)
}

// 伤害 = 攻击 × 倍率 × (1 + 增伤 + 特性加成) × (1 - 虚弱) × (1 - 格挡) × (1 + 破绽)
export function computeDamage(actor, target, skill) {
	const raw = actor.atk * skill.power *
		(1 + sumStatus(actor, 'dmgUp') + traitDamageUp(actor, skill)) *
		(1 - sumStatus(actor, 'weaken')) *
		(1 - Math.min(1, sumStatus(target, 'guard'))) *
		(1 + sumStatus(target, 'exposed'))
	return Math.max(1, Math.round(raw))
}

// ---------- 特性 ----------

// 特性伤害加成：match 中的条件（element / category / skillId）全部满足时生效
export function traitDamageUp(unit, skill) {
	const t = unit.trait
	if (!t || !t.damageUp) return 0
	const match = t.match || {}
	const valueOf = key => key === 'skillId' ? skill.id : skill[key]
	return Object.keys(match).every(key => valueOf(key) === match[key]) ? t.damageUp : 0
}

function traitGuardUp(unit) {
	return (unit.trait && unit.trait.guardUp) || 0
}

// ---------- 敌人 AI ----------

// 敌人的下一次行动：
// 1. 距离小于 ai.keepAway 且还能后退时远离
// 2. 按 ai.pattern 循环取下一个技能，精力不足时改用 ai.fallback
// 3. 技能可用就使用；超出射程就接近；否则不动
function planEnemyAction(battle, enemy) {
	const hero = resolveFoe(battle, enemy)
	const { pattern, fallback, keepAway } = enemy.ai
	if (keepAway && distanceBetween(enemy, hero) < keepAway && movedPos(enemy, hero, MOVE_RETREAT) !== enemy.pos) {
		return { type: 'move', dir: MOVE_RETREAT }
	}
	const byId = id => enemy.skills.find(s => s.id === id)
	let skill = byId(pattern[enemy.aiCursor % pattern.length])
	if (enemy.energy < skill.cost && fallback) skill = byId(fallback)
	if (canUseSkill(enemy, skill, hero)) return { type: 'skill', skill }
	if (skill.target === 'enemy' && distanceBetween(enemy, hero) > skill.range) return { type: 'move', dir: MOVE_APPROACH }
	return { type: 'move', dir: MOVE_STAY }
}

function enemyAct(battle, enemy, events) {
	const plan = planEnemyAction(battle, enemy)
	if (plan.type === 'skill') {
		enemy.aiCursor++
		useSkill(battle, enemy, plan.skill, null, events)
	} else {
		move(battle, enemy, plan.dir, null, events)
	}
}

const MOVE_NAMES = { [MOVE_APPROACH]: '接近', [MOVE_RETREAT]: '远离', [MOVE_STAY]: '不动' }

// 敌人意图（按当前距离预测，距离变化后可能改变）
function describeIntent(battle, enemy) {
	if (!enemy.ai || !foesOf(battle, enemy).length) return null
	const plan = planEnemyAction(battle, enemy)
	return {
		ticks: ticksToAction(enemy),
		name: plan.type === 'skill' ? plan.skill.name : MOVE_NAMES[plan.dir]
	}
}

// ---------- 状态效果 ----------

function sumStatus(unit, type) {
	return unit.statuses.filter(s => s.type === type).reduce((sum, s) => sum + s.value, 0)
}

// 同类状态不叠加，后施加的覆盖先前的
function addStatus(battle, unit, status, events) {
	removeStatus(unit, status.type)
	unit.statuses.push(status)
	events.push({ type: 'status', tick: battle.tick, targetId: unit.id, status: { ...status } })
}

function removeStatus(unit, type) {
	unit.statuses = unit.statuses.filter(s => s.type !== type)
}

function consumeDmgUp(unit) {
	unit.statuses = unit.statuses.filter(s => s.type !== 'dmgUp' || --s.casts > 0)
}
