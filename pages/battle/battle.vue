<template>
	<view class="page">
		<!-- 出战准备：选择角色和敌人 -->
		<view v-if="phase === 'prepare'">
			<view class="section-title">选择出战角色</view>
			<view class="card-list">
				<view v-for="c in characterList" :key="c.id" class="card" :class="{ active: c.id === heroId }" @click="heroId = c.id">
					<view class="card-name">{{ c.name }}</view>
					<view class="card-desc">{{ c.desc }}</view>
					<view class="card-stats">生命 {{ c.hp }} · 攻击 {{ c.atk }}</view>
					<view class="card-stats">敏捷 {{ c.agility }} · 速度 {{ c.speed }}</view>
					<view class="card-stats">精力 {{ c.energy }}（+{{ c.energyRegen }}/时刻）</view>
					<view class="card-trait">特性【{{ c.trait.name }}】{{ c.trait.desc }}</view>
					<view class="card-skills">
						<text v-for="id in c.skills" :key="id" class="tag">{{ skillLabel(id) }}</text>
					</view>
				</view>
			</view>
			<view class="section-title">选择敌人</view>
			<view class="card-list">
				<view v-for="e in enemyList" :key="e.id" class="card" :class="{ active: e.id === enemyId }" @click="enemyId = e.id">
					<view class="card-name">{{ e.name }}</view>
					<view class="card-desc">{{ e.desc }}</view>
					<view class="card-stats">生命 {{ e.hp }} · 攻击 {{ e.atk }}</view>
					<view class="card-stats">敏捷 {{ e.agility }} · 速度 {{ e.speed }}</view>
				</view>
			</view>
			<button class="primary" type="primary" @click="startBattle">开始战斗</button>
		</view>

		<!-- 战斗 -->
		<view v-else>
			<view class="time">第 {{ tick }} 时刻</view>

			<view v-for="u in enemyUnits" :key="u.id" class="unit enemy" :class="{ dead: u.hp <= 0 }">
				<view class="unit-head">
					<text class="unit-name">{{ u.name }}</text>
					<text class="status" v-for="s in u.statuses" :key="s.type">{{ statusLabel(s) }}</text>
				</view>
				<view class="bar"><view class="bar-fill hp" :style="{ width: percent(u.hp, u.maxHp) }"></view></view>
				<view class="bar-text">生命 {{ u.hp }}/{{ u.maxHp }}</view>
				<view v-if="u.maxEnergy > 0" class="bar"><view class="bar-fill energy" :style="{ width: percent(u.energy, u.maxEnergy) }"></view></view>
				<view v-if="u.maxEnergy > 0" class="bar-text">精力 {{ u.energy }}/{{ u.maxEnergy }}（+{{ u.energyRegen }}/时刻）</view>
				<view class="bar"><view class="bar-fill ap" :style="{ width: percent(u.ap, actionCost) }"></view></view>
				<view class="bar-text">行动点 {{ u.ap }}/{{ actionCost }} · 敏捷 {{ u.agility }} · 速度 {{ u.speed }}</view>
				<view class="intent" v-if="u.intent">意图：{{ u.intent.ticks === 0 ? '本时刻' : u.intent.ticks + ' 时刻后' }}【{{ u.intent.name }}】</view>
			</view>

			<!-- 距离条：玩家在左，敌人在右 -->
			<view class="distance">
				<view class="distance-text">距离 {{ distance }}</view>
				<view class="track">
					<view v-for="u in units" :key="u.id" class="marker" :class="[u.side, { dead: u.hp <= 0 }]" :style="{ left: u.pos + '%' }">{{ u.name.slice(0, 1) }}</view>
				</view>
			</view>

			<view v-if="hero" class="unit hero">
				<view class="unit-head">
					<text class="unit-name">{{ hero.name }}</text>
					<text class="status" v-for="s in hero.statuses" :key="s.type">{{ statusLabel(s) }}</text>
				</view>
				<view class="bar"><view class="bar-fill hp" :style="{ width: percent(hero.hp, hero.maxHp) }"></view></view>
				<view class="bar-text">生命 {{ hero.hp }}/{{ hero.maxHp }}</view>
				<view class="bar"><view class="bar-fill energy" :style="{ width: percent(hero.energy, hero.maxEnergy) }"></view></view>
				<view class="bar-text">精力 {{ hero.energy }}/{{ hero.maxEnergy }}（+{{ hero.energyRegen }}/时刻）</view>
				<view class="bar"><view class="bar-fill ap" :style="{ width: percent(hero.ap, actionCost) }"></view></view>
				<view class="bar-text">行动点 {{ hero.ap }}/{{ actionCost }} · 敏捷 {{ hero.agility }} · 速度 {{ hero.speed }}</view>
				<view class="intent" v-if="hero.trait">特性【{{ hero.trait.name }}】{{ hero.trait.desc }}</view>
			</view>

			<view v-if="phase === 'battle'">
				<view class="turn-tip">{{ playing ? '……' : '轮到你行动：使用技能或移动' }}</view>
				<view class="moves">
					<view v-for="m in actions.moves" :key="m.dir" class="move" :class="{ disabled: !m.usable || playing }" @click="onMove(m)">
						{{ moveNames[m.dir] }}<text v-if="m.dir !== 'stay'" class="move-step"> {{ moveStep }}</text>
					</view>
				</view>
				<view class="skills">
					<view v-for="o in actions.skills" :key="o.skill.id" class="skill" :class="{ disabled: !o.usable || playing, magic: o.skill.category === 'magic' }" @click="onSkill(o)">
						<view class="skill-name">{{ o.skill.name }} Lv{{ o.skill.level }}</view>
						<view class="skill-info">
							<text v-if="o.skill.target === 'enemy'" :class="{ warn: !o.inRange }">射程 {{ o.skill.range }}</text>
							<text v-else>自身</text>
							<text v-if="o.skill.cost"> · 精力 {{ o.skill.cost }}</text>
						</view>
						<view class="skill-info">熟练 {{ proficiencyText(o.skill) }}</view>
					</view>
				</view>
			</view>

			<view v-if="phase === 'result'" class="result">
				<view class="result-title">{{ resultWin ? '胜利' : '失败' }}</view>
				<view class="result-line" v-for="(count, id) in castCounts" :key="id">{{ skillLabel(id) }} 施展 {{ count }} 次</view>
				<view class="result-line levelup" v-for="l in levelUps" :key="l.skillId">【{{ l.name }}】升级 Lv{{ l.from }} → Lv{{ l.to }}</view>
				<view class="result-actions">
					<button type="primary" @click="startBattle">再战</button>
					<button @click="phase = 'prepare'">返回</button>
				</view>
			</view>

			<view class="log">
				<view v-for="(line, i) in logs" :key="i" class="log-line">{{ line }}</view>
			</view>
		</view>
	</view>
</template>

<script>
	import { markRaw } from 'vue'
	import skillDefs from '@/common/config/skills.js'
	import characters from '@/common/config/characters.js'
	import enemies from '@/common/config/enemies.js'
	import {
		createBattle, run, act, getActions, getHero, snapshot, isOver, moveStep,
		SIDE_HERO, SIDE_ENEMY, STATUS_WIN, ACTION_COST, MOVE_APPROACH, MOVE_RETREAT, MOVE_STAY
	} from '@/common/battle/engine.js'
	import { settleProficiency, nextThreshold } from '@/common/battle/skill.js'
	import { loadSkillProgress, saveSkillProgress } from '@/common/battle/save.js'

	// 每个时刻的演出时长（毫秒）
	const TICK_MS = 500
	const MAX_LOGS = 50

	const STATUS_NAMES = {
		guard: '格挡',
		exposed: '破绽',
		dmgUp: '增伤',
		speedUp: '敏捷',
		weaken: '虚弱'
	}

	const MOVE_NAMES = {
		[MOVE_APPROACH]: '接近',
		[MOVE_RETREAT]: '远离',
		[MOVE_STAY]: '不动'
	}

	export default {
		data() {
			return {
				phase: 'prepare', // prepare | battle | result
				characterList: Object.values(characters),
				enemyList: Object.values(enemies),
				heroId: 'swordsman',
				enemyId: 'slime',
				progress: {},
				battle: null,
				tick: 0,
				units: [],
				actions: { distance: 0, skills: [], moves: [] },
				moveStep: 0,
				playing: false,
				logs: [],
				resultWin: false,
				castCounts: {},
				levelUps: [],
				actionCost: ACTION_COST,
				moveNames: MOVE_NAMES
			}
		},
		computed: {
			hero() {
				return this.units.find(u => u.side === SIDE_HERO)
			},
			enemyUnits() {
				return this.units.filter(u => u.side === SIDE_ENEMY)
			},
			// 与第一个存活敌人的距离
			distance() {
				const target = this.enemyUnits.find(u => u.hp > 0) || this.enemyUnits[0]
				return this.hero && target ? Math.abs(target.pos - this.hero.pos) : 0
			}
		},
		onLoad(query) {
			if (characters[query.hero]) this.heroId = query.hero
			if (enemies[query.enemy]) this.enemyId = query.enemy
			this.progress = loadSkillProgress()
		},
		onUnload() {
			clearTimeout(this.timer)
		},
		methods: {
			startBattle() {
				clearTimeout(this.timer)
				this.battle = markRaw(createBattle({
					heroes: [characters[this.heroId]],
					enemies: [enemies[this.enemyId]],
					skillDefs,
					progress: this.progress
				}))
				this.logs = []
				this.levelUps = []
				this.phase = 'battle'
				this.sync()
				this.play(run(this.battle))
			},
			// 用引擎当前状态刷新界面
			sync() {
				this.tick = this.battle.tick
				this.units = snapshot(this.battle)
				this.actions = getActions(this.battle)
				this.moveStep = moveStep(getHero(this.battle))
			},
			onSkill(option) {
				if (this.playing || !option.usable) return
				this.play(act(this.battle, { type: 'skill', skillId: option.skill.id }))
			},
			onMove(option) {
				if (this.playing || !option.usable) return
				this.play(act(this.battle, { type: 'move', dir: option.dir }))
			},
			// 依次回放引擎算出的帧，每个时刻演出 TICK_MS
			play(frames) {
				this.playing = true
				let i = 0
				const next = () => {
					if (i >= frames.length) {
						this.playing = false
						this.sync()
						if (isOver(this.battle)) this.finish()
						return
					}
					const frame = frames[i++]
					const delay = (frame.tick - this.tick) * TICK_MS
					this.timer = setTimeout(() => {
						this.tick = frame.tick
						this.units = frame.units
						frame.events.forEach(e => this.log(e))
						next()
					}, delay)
				}
				next()
			},
			finish() {
				const { progress, levelUps } = settleProficiency(this.progress, this.battle.castCounts, skillDefs)
				this.progress = progress
				saveSkillProgress(progress)
				this.castCounts = { ...this.battle.castCounts }
				this.levelUps = levelUps
				this.resultWin = this.battle.status === STATUS_WIN
				this.phase = 'result'
			},
			log(e) {
				const name = id => (this.units.find(u => u.id === id) || {}).name
				let text
				switch (e.type) {
					case 'move': text = `${name(e.unitId)} ${MOVE_NAMES[e.dir]}，距离 ${e.distance}`; break
					case 'cast': text = `${name(e.actorId)} 施展【${e.skillName}】`; break
					case 'damage': text = `${name(e.targetId)} 受到 ${e.amount} 伤害${e.guarded ? '（格挡）' : ''}`; break
					case 'guardBreak': text = `${name(e.targetId)} 的格挡解除`; break
					case 'heal': text = `${name(e.targetId)} 恢复 ${e.amount} 生命`; break
					case 'apDown': text = `${name(e.targetId)} 行动点 -${e.amount}`; break
					case 'status': text = `${name(e.targetId)} 获得${this.statusLabel(e.status)}`; break
					case 'defeat': text = `${name(e.targetId)} 被击败`; break
					default: return
				}
				this.logs.unshift(`[${e.tick}] ${text}`)
				if (this.logs.length > MAX_LOGS) this.logs.pop()
			},
			statusLabel(s) {
				const value = s.type === 'speedUp' ? `+${s.value}` : `${Math.round(s.value * 100)}%`
				const left = s.ticks !== undefined ? ` ${s.ticks}时刻` : s.casts !== undefined ? ` ${s.casts}次` : ''
				return `${STATUS_NAMES[s.type]} ${value}${left}`
			},
			skillLabel(id) {
				return skillDefs[id].name
			},
			proficiencyText(skill) {
				const casts = this.progress[skill.id] || 0
				const next = nextThreshold(skillDefs[skill.id], casts)
				return next === null ? `${casts}（满级）` : `${casts} → ${next}`
			},
			percent(value, max) {
				return `${max > 0 ? Math.max(0, Math.min(100, Math.round(value / max * 100))) : 0}%`
			}
		}
	}
</script>

<style>
	.page {
		padding: 20rpx;
		font-size: 28rpx;
	}

	.section-title {
		margin: 20rpx 0 10rpx;
		font-weight: bold;
	}

	.card-list {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
	}

	.card {
		width: 48%;
		box-sizing: border-box;
		margin-bottom: 16rpx;
		padding: 16rpx;
		border: 2rpx solid #ddd;
		border-radius: 12rpx;
		background: #fff;
	}

	.card.active {
		border-color: #007AFF;
		background: #eef5ff;
	}

	.card-name {
		font-weight: bold;
	}

	.card-desc,
	.card-stats {
		font-size: 24rpx;
		color: #666;
	}

	.card-trait {
		font-size: 24rpx;
		color: #e6a23c;
	}

	.tag {
		display: inline-block;
		margin: 6rpx 8rpx 0 0;
		padding: 0 8rpx;
		font-size: 22rpx;
		border-radius: 6rpx;
		background: #f0f0f0;
	}

	.primary {
		margin-top: 20rpx;
	}

	.time {
		text-align: center;
		color: #888;
	}

	.unit {
		margin: 16rpx 0;
		padding: 16rpx;
		border-radius: 12rpx;
		background: #fff;
	}

	.unit.enemy {
		border-left: 8rpx solid #e64340;
	}

	.unit.hero {
		border-left: 8rpx solid #007AFF;
	}

	.unit.dead {
		opacity: 0.4;
	}

	.unit-name {
		font-weight: bold;
		margin-right: 12rpx;
	}

	.status {
		margin-right: 8rpx;
		padding: 0 8rpx;
		font-size: 22rpx;
		border-radius: 6rpx;
		background: #fff3cd;
	}

	.bar {
		height: 14rpx;
		margin-top: 10rpx;
		border-radius: 7rpx;
		background: #eee;
		overflow: hidden;
	}

	.bar-fill {
		height: 100%;
		transition: width 0.3s;
	}

	.bar-fill.hp {
		background: #e64340;
	}

	.bar-fill.energy {
		background: #6c5ce7;
	}

	.bar-fill.ap {
		background: #f0ad4e;
	}

	.bar-text,
	.intent {
		font-size: 22rpx;
		color: #666;
	}

	.distance {
		padding: 16rpx 30rpx;
		border-radius: 12rpx;
		background: #fff;
	}

	.distance-text {
		text-align: center;
		font-weight: bold;
	}

	.track {
		position: relative;
		height: 48rpx;
		margin-top: 10rpx;
		border-bottom: 4rpx solid #ccc;
	}

	.marker {
		position: absolute;
		top: 0;
		width: 44rpx;
		height: 44rpx;
		margin-left: -22rpx;
		line-height: 44rpx;
		text-align: center;
		font-size: 22rpx;
		color: #fff;
		border-radius: 50%;
		transition: left 0.3s;
	}

	.marker.hero {
		background: #007AFF;
	}

	.marker.enemy {
		background: #e64340;
	}

	.marker.dead {
		opacity: 0.3;
	}

	.turn-tip {
		margin: 16rpx 0 8rpx;
		text-align: center;
		color: #888;
	}

	.moves {
		display: flex;
		justify-content: space-between;
		margin-bottom: 16rpx;
	}

	.move {
		width: 31%;
		padding: 16rpx 0;
		text-align: center;
		border-radius: 12rpx;
		color: #fff;
		background: #09bb07;
	}

	.move.disabled {
		background: #bbb;
	}

	.move-step {
		font-size: 22rpx;
	}

	.skills {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
	}

	.skill {
		width: 48%;
		box-sizing: border-box;
		margin-bottom: 16rpx;
		padding: 16rpx;
		border-radius: 12rpx;
		color: #fff;
		background: #007AFF;
	}

	.skill.magic {
		background: #6c5ce7;
	}

	.skill.disabled {
		background: #bbb;
	}

	.skill-name {
		font-weight: bold;
	}

	.skill-info {
		font-size: 22rpx;
	}

	.warn {
		color: #ffdd57;
	}

	.result {
		padding: 20rpx;
		border-radius: 12rpx;
		text-align: center;
		background: #fff;
	}

	.result-title {
		font-size: 40rpx;
		font-weight: bold;
	}

	.result-line {
		color: #666;
	}

	.result-line.levelup {
		color: #e6a23c;
		font-weight: bold;
	}

	.result-actions {
		display: flex;
		margin-top: 20rpx;
	}

	.result-actions button {
		flex: 1;
		margin: 0 10rpx;
	}

	.log {
		margin-top: 20rpx;
		padding: 16rpx;
		border-radius: 12rpx;
		background: #fff;
	}

	.log-line {
		font-size: 22rpx;
		color: #555;
	}
</style>
