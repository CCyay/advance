// 战斗引擎单元测试，运行：npm run test:battle
import test from 'node:test'
import assert from 'node:assert/strict'

import skillDefs from '../common/config/skills.js'
import characters, { ATTR_MAX, ATTR_NAMES, unmetRequirements } from '../common/config/characters.js'
import enemies from '../common/config/enemies.js'
import {
	createBattle, run, act, getHero, getEnemies, getActions, computeDamage, distanceBetween,
	STATUS_SELECT, STATUS_WIN, STATUS_LOSE, MAX_DISTANCE
} from '../common/battle/engine.js'
import { levelForCasts, resolveSkill, settleProficiency, nextThreshold } from '../common/battle/skill.js'

function unit(overrides) {
	return { id: 'u', name: '单位', hp: 1000, atk: 10, agility: 40, speed: 40, energy: 0, energyRegen: 0, skills: ['strike'], ...overrides }
}

// 只会原地不动的敌人（射程够不着时也不接近）
function dummyEnemy(overrides) {
	return unit({ agility: 1, speed: 0, skills: ['strike'], ai: { pattern: ['strike'] }, ...overrides })
}

function start(heroes, enemyList, extra = {}) {
	const battle = createBattle({ heroes, enemies: enemyList, skillDefs, ...extra })
	const frames = run(battle)
	return { battle, frames }
}

// 把敌我距离直接设为指定值（测试技能效果时跳过移动）
function setDistance(battle, distance) {
	getEnemies(battle).forEach(e => { e.pos = getHero(battle).pos + distance })
}

function eventsOf(frames, type) {
	return frames.flatMap(f => f.events).filter(e => e.type === type)
}

const STAY = { type: 'move', dir: 'stay' }
const APPROACH = { type: 'move', dir: 'approach' }
const RETREAT = { type: 'move', dir: 'retreat' }
const skill = (skillId) => ({ type: 'skill', skillId })

// 连续「不动」，记录玩家每次行动的时刻
function actionTicks(agility, count) {
	const { battle } = start([unit({ agility })], [dummyEnemy()])
	const ticks = [battle.tick]
	while (ticks.length < count) {
		act(battle, STAY)
		ticks.push(battle.tick)
	}
	return ticks
}

test('行动点：敏捷 40 在第 3、5 时刻行动，第 1、2、4 时刻不能行动', () => {
	assert.deepEqual(actionTicks(40, 4), [3, 5, 8, 10])
	assert.deepEqual(actionTicks(50, 3), [2, 4, 6])
	assert.deepEqual(actionTicks(100, 3), [1, 2, 3])
	assert.deepEqual(actionTicks(30, 3), [4, 7, 10])
})

test('轮到玩家时暂停，帧为每个时刻一帧', () => {
	const { battle, frames } = start([unit({ agility: 40 })], [dummyEnemy()])
	assert.equal(battle.status, STATUS_SELECT)
	assert.deepEqual(frames.map(f => f.tick), [1, 2, 3])
	assert.equal(getHero(battle).ap, 120)
	act(battle, STAY)
	assert.equal(getHero(battle).ap, 100)
	assert.equal(battle.tick, 5)
})

test('同一时刻都能行动：行动点多的先，相同时玩家先', () => {
	// 双方敏捷 50，第 2 时刻行动点都是 100，玩家先手直接击败敌人
	const tie = createBattle({ heroes: [unit({ agility: 50, atk: 100 })], enemies: [unit({ hp: 50, agility: 50, atk: 100, ai: { pattern: ['strike'] } })], skillDefs })
	setDistance(tie, 0)
	run(tie)
	assert.equal(tie.tick, 2)
	assert.equal(getEnemies(tie)[0].ap, 100)
	act(tie, skill('strike'))
	assert.equal(tie.status, STATUS_WIN)

	// 敌人行动点更多时先行动
	const enemyFirst = createBattle({ heroes: [unit({ agility: 50 })], enemies: [unit({ agility: 60, atk: 7, ai: { pattern: ['strike'] } })], skillDefs })
	setDistance(enemyFirst, 0)
	const frames = run(enemyFirst)
	assert.equal(enemyFirst.tick, 2)
	assert.deepEqual(eventsOf(frames, 'damage').map(e => [e.tick, e.targetId, e.amount]), [[2, 'hero-0', 7]])
})

test('移动：遇敌距离 100，每次移动距离 = 速度 / 2，开局不能远离', () => {
	const { battle } = start([unit({ speed: 40 })], [dummyEnemy()])
	const hero = getHero(battle)
	const enemy = getEnemies(battle)[0]
	assert.equal(distanceBetween(hero, enemy), MAX_DISTANCE)
	const moves = getActions(battle).moves
	assert.equal(moves.find(m => m.dir === 'retreat').usable, false)
	assert.equal(moves.find(m => m.dir === 'approach').usable, true)
	assert.throws(() => act(battle, RETREAT), /当前不能移动/)

	const frames = act(battle, APPROACH)
	assert.deepEqual(eventsOf(frames, 'move')[0], { type: 'move', tick: 3, unitId: 'hero-0', dir: 'approach', from: 0, to: 20, distance: 80 })
	// 拉近之后可以远离
	assert.equal(getActions(battle).moves.find(m => m.dir === 'retreat').usable, true)
})

test('移动：接近不会越过目标，速度差决定追逐结果', () => {
	const { battle } = start([unit({ speed: 100 })], [dummyEnemy()])
	setDistance(battle, 30)
	act(battle, APPROACH)
	assert.equal(distanceBetween(getHero(battle), getEnemies(battle)[0]), 0)
	assert.equal(getActions(battle).moves.find(m => m.dir === 'approach').usable, false)

	// 玩家速度 40 接近，敌人速度 30 远离（保持距离 60）：每轮缩短 20 - 15 = 5
	const chase = createBattle({
		heroes: [unit({ agility: 50, speed: 40 })],
		enemies: [unit({ agility: 50, speed: 30, skills: ['strike'], ai: { pattern: ['strike'], keepAway: 60 } })],
		skillDefs
	})
	run(chase)
	chase.units[0].pos = 0
	chase.units[1].pos = 50
	act(chase, APPROACH)
	assert.equal(distanceBetween(chase.units[0], chase.units[1]), 45)
})

test('射程：超出射程的技能不能使用', () => {
	const { battle } = start([unit({ energy: 100, skills: ['strike', 'fireball'] })], [dummyEnemy()])
	let options = getActions(battle).skills
	assert.equal(options.find(o => o.skill.id === 'strike').usable, false)
	assert.equal(options.find(o => o.skill.id === 'fireball').usable, false)
	setDistance(battle, 60)
	options = getActions(battle).skills
	assert.equal(options.find(o => o.skill.id === 'fireball').usable, true)
	assert.equal(options.find(o => o.skill.id === 'strike').inRange, false)
	assert.throws(() => act(battle, skill('strike')), /当前不能使用/)
	setDistance(battle, 10)
	assert.equal(getActions(battle).skills.find(o => o.skill.id === 'strike').usable, true)
})

test('格挡：占用一次行动，不消耗精力，受到一次攻击后解除', () => {
	const battle = createBattle({
		heroes: [unit({ agility: 50, energy: 0, skills: ['strike', 'guard'] })],
		enemies: [unit({ agility: 40, atk: 10, ai: { pattern: ['strike'] } })],
		skillDefs
	})
	setDistance(battle, 0)
	run(battle) // 第 2 时刻轮到玩家
	const frames = act(battle, skill('guard'))
	assert.equal(getHero(battle).energy, 0)
	// 敌人第 3 时刻攻击被格挡，第 4 时刻玩家再次行动
	assert.deepEqual(eventsOf(frames, 'damage').map(e => [e.tick, e.amount, e.guarded]), [[3, 5, true]])
	assert.equal(eventsOf(frames, 'guardBreak').length, 1)
	assert.equal(battle.tick, 4)
	assert.equal(getActions(battle).skills.find(o => o.skill.id === 'guard').usable, true)
})

// 文档 5.6 时间轴：剑士（敏捷 40）对战史莱姆（敏捷 30），贴身
test('文档 5.6 时间轴', () => {
	const battle = createBattle({ heroes: [characters.swordsman], enemies: [enemies.slime], skillDefs })
	setDistance(battle, 0)
	run(battle)
	assert.equal(battle.tick, 3)
	assert.equal(getEnemies(battle)[0].ap, 90)

	let frames = act(battle, skill('guard'))
	assert.deepEqual(eventsOf(frames, 'damage').map(e => [e.tick, e.amount, e.guarded]), [[4, 3, true]])
	assert.equal(battle.tick, 5)

	frames = act(battle, skill('heavy'))
	const hits = eventsOf(frames, 'damage')
	assert.deepEqual(hits.map(e => [e.tick, e.targetId, e.amount]), [[5, 'enemy-0', 21], [7, 'hero-0', 8]])
})

test('快刺返还行动点；重击露出破绽', () => {
	const { battle } = start([unit({ agility: 50, skills: ['stab', 'heavy'] })], [dummyEnemy()])
	setDistance(battle, 0)
	act(battle, skill('stab'))
	// 第 2 时刻行动：100 - 100 + 30 = 30，第 3 时刻 80，第 4 时刻 130
	assert.equal(battle.tick, 4)
	act(battle, skill('heavy'))
	const hero = getHero(battle)
	assert.equal(hero.statuses.find(s => s.type === 'exposed').value, 0.3)
	assert.equal(computeDamage(getEnemies(battle)[0], hero, resolveSkill(skillDefs.strike, 1)), 13)
})

test('精力每时刻回复，魔法技能消耗精力', () => {
	const { battle } = start([unit({ agility: 40, energy: 100, energyRegen: 3, skills: ['fireball'] })], [dummyEnemy()])
	setDistance(battle, 50)
	const hero = getHero(battle)
	// 第 3 时刻轮到玩家时，已结束 2 个时刻，回复 6（已满不再增加）
	assert.equal(hero.energy, 100)
	act(battle, skill('fireball'))
	// 第 3 时刻结束回复 3；第 4 时刻结束回复 3；第 5 时刻轮到玩家
	assert.equal(hero.energy, 100 - 30 + 6)
})

test('冰锥降低目标行动点；虚弱降低目标伤害；疾风提升敏捷', () => {
	const { battle } = start([unit({ agility: 50, energy: 200, skills: ['icicle', 'weaken', 'haste', 'warcry'] })], [dummyEnemy({ agility: 30 })])
	setDistance(battle, 40)
	const enemy = getEnemies(battle)[0]
	const before = enemy.ap
	const frames = act(battle, skill('icicle'))
	assert.deepEqual(eventsOf(frames, 'apDown')[0].amount, 50)
	assert.ok(enemy.ap < before + 2 * 30)

	act(battle, skill('weaken'))
	assert.equal(enemy.statuses.find(s => s.type === 'weaken').value, 0.3)

	act(battle, skill('haste'))
	assert.equal(getHero(battle).statuses.find(s => s.type === 'speedUp').value, 20)
	assert.equal(battle.units[0].agility + 20, 70)

	act(battle, skill('warcry'))
	assert.equal(getHero(battle).statuses.find(s => s.type === 'dmgUp').casts, 3)
})

test('特性：元素 / 类别 / 指定技能增伤，格挡加成', () => {
	const mage = createBattle({ heroes: [characters.mage], enemies: [dummyEnemy()], skillDefs })
	const hero = getHero(mage)
	const enemy = getEnemies(mage)[0]
	assert.equal(computeDamage(hero, enemy, hero.skills.find(s => s.id === 'icicle')), Math.round(10 * 0.8 * 1.2))
	assert.equal(computeDamage(hero, enemy, hero.skills.find(s => s.id === 'fireball')), Math.round(10 * 1.6))

	const sword = createBattle({ heroes: [characters.swordsman], enemies: [dummyEnemy()], skillDefs })
	const s = getHero(sword)
	assert.equal(computeDamage(s, getEnemies(sword)[0], s.skills.find(x => x.id === 'strike')), Math.round(12 * 1.1))

	const knight = createBattle({ heroes: [characters.knight], enemies: [dummyEnemy()], skillDefs })
	run(knight)
	act(knight, skill('guard'))
	assert.equal(getHero(knight).statuses.find(x => x.type === 'guard').value, 0.7)
})

test('胜负判定', () => {
	const { battle: win } = start([unit({ atk: 100 })], [dummyEnemy({ hp: 50 })])
	setDistance(win, 0)
	const frames = act(win, skill('strike'))
	assert.equal(eventsOf(frames, 'defeat').length, 1)
	assert.equal(win.status, STATUS_WIN)

	const lose = createBattle({ heroes: [unit({ hp: 5, agility: 1 })], enemies: [unit({ atk: 100, agility: 100, ai: { pattern: ['strike'] } })], skillDefs })
	setDistance(lose, 0)
	run(lose)
	assert.equal(lose.status, STATUS_LOSE)
})

test('敌人 AI：超出射程时接近，进入射程后攻击；远程敌人保持距离', () => {
	const { battle, frames } = start([unit({ agility: 1 })], [unit({ agility: 100, speed: 60, atk: 5, ai: { pattern: ['strike'] } })])
	assert.ok(eventsOf(frames, 'move').length >= 3)
	assert.ok(eventsOf(frames, 'damage').length > 0)

	const wizard = createBattle({ heroes: [unit({ agility: 1 })], enemies: [enemies.wizard], skillDefs })
	setDistance(wizard, 20)
	const wf = run(wizard)
	assert.equal(eventsOf(wf, 'move')[0].dir, 'retreat')
	assert.ok(eventsOf(wf, 'cast').some(e => e.skillId === 'fireball'))
	assert.equal(battle.status === STATUS_SELECT || battle.status === STATUS_LOSE, true)
})

test('熟练度与升级', () => {
	const strike = skillDefs.strike
	assert.equal(levelForCasts(strike, 9), 1)
	assert.equal(levelForCasts(strike, 10), 2)
	assert.equal(levelForCasts(strike, 9999), 5)
	assert.equal(nextThreshold(strike, 12), 30)
	assert.equal(nextThreshold(strike, 150), null)
	assert.deepEqual([1, 2, 3, 4, 5].map(lv => resolveSkill(strike, lv).power), [1.0, 1.1, 1.2, 1.3, 1.45])
	assert.equal(resolveSkill(skillDefs.fireball, 5).cost, 24)

	const { progress, levelUps } = settleProficiency({ strike: 8 }, { strike: 3, guard: 1 }, skillDefs)
	assert.deepEqual(progress, { strike: 11, guard: 1 })
	assert.deepEqual(levelUps, [{ skillId: 'strike', name: '斩击', from: 1, to: 2 }])

	const battle = createBattle({ heroes: [characters.swordsman], enemies: [enemies.slime], skillDefs, progress: { strike: 30 } })
	assert.equal(getHero(battle).skills.find(x => x.id === 'strike').level, 3)
	assert.equal(getEnemies(battle)[0].skills[0].level, 1)

	// 移动不计入熟练度
	const b = start([unit()], [dummyEnemy()]).battle
	act(b, APPROACH)
	assert.deepEqual(b.castCounts, {})
})

test('角色配置：属性不超过上限，默认技能满足属性要求', () => {
	for (const c of Object.values(characters)) {
		for (const attr of Object.keys(ATTR_NAMES)) {
			assert.ok(typeof c[attr] === 'number' && c[attr] <= ATTR_MAX, `${c.name} ${attr}`)
		}
		for (const id of c.skills) {
			assert.deepEqual(unmetRequirements(c, skillDefs[id]), [], `${c.name} ${id}`)
		}
	}
	assert.deepEqual(unmetRequirements(characters.knight, skillDefs.fireball), [{ attr: 'energy', need: 40, have: 20 }])
})

test('所有角色对所有敌人都能打完（能攻击就用第一个可用的攻击技能，否则接近）', () => {
	for (const hero of Object.values(characters)) {
		for (const enemy of Object.values(enemies)) {
			const { battle } = start([hero], [enemy])
			for (let i = 0; i < 500 && battle.status === STATUS_SELECT; i++) {
				const option = getActions(battle).skills.find(o => o.usable && o.skill.power)
				if (option) act(battle, skill(option.skill.id))
				else if (getActions(battle).moves.find(m => m.dir === 'approach').usable) act(battle, APPROACH)
				else act(battle, STAY)
			}
			assert.ok([STATUS_WIN, STATUS_LOSE].includes(battle.status), `${hero.name} vs ${enemy.name}`)
		}
	}
})
