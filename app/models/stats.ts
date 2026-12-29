import { TOTAL_GUESSES } from "#app/constants.ts"
import { GameStatus } from "#app/generated/prisma/client.ts"
import type { User } from "#app/generated/prisma/client.ts"
import { gameDayKey } from "#app/models/game.ts"
import { db } from "#app/utils/db.ts"

export type FinishedGame = {
	dayKey: string
	won: boolean
	guessCount: number
}

type NumberTuple<
	Count extends number,
	Items extends Array<number> = [],
> = Items["length"] extends Count ? Items : NumberTuple<Count, [...Items, number]>

export type GuessDistribution = NumberTuple<typeof TOTAL_GUESSES>

export type PlayerStats = {
	played: number
	winPercent: number
	currentStreak: number
	maxStreak: number
	distribution: GuessDistribution
	highlightGuess: number | null
}

function shiftDayKey(key: string, days: number) {
	let parts = key.split("-")
	let year = Number(parts[0])
	let month = Number(parts[1])
	let date = Number(parts[2])
	let utc = new Date(Date.UTC(year, month - 1, date))
	utc.setUTCDate(utc.getUTCDate() + days)
	let nextYear = String(utc.getUTCFullYear()).padStart(4, "0")
	let nextMonth = String(utc.getUTCMonth() + 1).padStart(2, "0")
	let nextDate = String(utc.getUTCDate()).padStart(2, "0")
	return `${nextYear}-${nextMonth}-${nextDate}`
}

function streakEndingAt(days: Map<string, boolean>, startKey: string) {
	let count = 0
	let key = startKey
	while (days.get(key) === true) {
		count += 1
		key = shiftDayKey(key, -1)
	}
	return count
}

export function computeStreaks(games: Array<FinishedGame>, todayKey: string) {
	let days = new Map<string, boolean>()
	for (let game of games) {
		days.set(game.dayKey, game.won)
	}
	let today = days.get(todayKey)
	let currentStreak = 0
	if (today === true) {
		currentStreak = streakEndingAt(days, todayKey)
	} else if (today == null) {
		currentStreak = streakEndingAt(days, shiftDayKey(todayKey, -1))
	}

	let maxStreak = 0
	let run = 0
	let previousWin: string | null = null
	let keys = [...days.keys()].sort()
	for (let key of keys) {
		if (days.get(key) !== true) {
			run = 0
			previousWin = null
			continue
		}
		if (previousWin != null && shiftDayKey(previousWin, 1) === key) {
			run += 1
		} else {
			run = 1
		}
		previousWin = key
		if (run > maxStreak) maxStreak = run
	}

	return { currentStreak, maxStreak }
}

export function mostCommonGuesses(distribution: GuessDistribution): Array<number> {
	let max = Math.max(...distribution)
	if (max === 0) return []
	let guesses: Array<number> = []
	for (let index = 0; index < distribution.length; index += 1) {
		if (distribution[index] === max) guesses.push(index + 1)
	}
	return guesses
}

export function latestWinningGuess(games: Array<FinishedGame>): number | null {
	let latestKey = ""
	let guessCount: number | null = null
	for (let game of games) {
		if (!game.won) continue
		if (guessCount == null || game.dayKey >= latestKey) {
			latestKey = game.dayKey
			guessCount = game.guessCount
		}
	}
	return guessCount
}

export function computePlayerStats(
	games: Array<FinishedGame>,
	todayKey: string,
	highlightGuess: number | null,
): PlayerStats {
	let played = games.length
	let wins = 0
	let distribution = Array.from({ length: TOTAL_GUESSES }, () => 0) as GuessDistribution
	for (let game of games) {
		if (!game.won) continue
		wins += 1
		if (game.guessCount >= 1 && game.guessCount <= TOTAL_GUESSES) {
			let index = game.guessCount - 1
			let current = distribution[index]
			if (current != null) distribution[index] = current + 1
		}
	}

	let { currentStreak, maxStreak } = computeStreaks(games, todayKey)
	let winPercent = played === 0 ? 0 : Math.round((wins / played) * 100)

	return {
		played,
		winPercent,
		currentStreak,
		maxStreak,
		distribution,
		highlightGuess,
	}
}

export async function loadPlayerStats(
	userId: User["id"],
	now: Date,
	highlightGuess?: number | null,
) {
	let games = await db.game.findMany({
		where: { userId },
		select: {
			day: true,
			status: true,
			guesses: { select: { guess: true } },
		},
	})

	let finished: Array<FinishedGame> = []
	for (let game of games) {
		if (game.status !== GameStatus.WON && game.status !== GameStatus.COMPLETE) continue
		finished.push({
			dayKey: gameDayKey(game.day),
			won: game.status === GameStatus.WON,
			guessCount: game.guesses.length,
		})
	}

	let highlight = highlightGuess === undefined ? latestWinningGuess(finished) : highlightGuess
	return computePlayerStats(finished, gameDayKey(now), highlight)
}
