// 本地存档

const SKILL_PROGRESS_KEY = 'advance.skillProgress'

// 技能熟练度 { skillId: 累计施展次数 }
export function loadSkillProgress() {
	try {
		return uni.getStorageSync(SKILL_PROGRESS_KEY) || {}
	} catch (e) {
		return {}
	}
}

export function saveSkillProgress(progress) {
	uni.setStorageSync(SKILL_PROGRESS_KEY, progress)
}
