import { TOTAL_GUESSES } from "#app/constants.ts"
import type { User } from "#app/generated/prisma/client.ts"
import { gameDayKey } from "#app/models/game.ts"
import { db } from "#app/utils/db.ts"

export type FinishedGame = {
	dayKey: string
	won: boolean
	guessCount: number
}

export type GuessDistribution = Array<number>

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
	return guessCount === 0 ? null : guessCount
}

export function computePlayerStats(
	games: Array<FinishedGame>,
	todayKey: string,
	highlightGuess: number | null,
): PlayerStats {
	let played = games.length
	let wins = 0
	let distribution = Array.from({ length: TOTAL_GUESSES }, () => 0)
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
	let today = gameDayKey(now)
	let rows = await db.$queryRaw<
		Array<{
			played: number
			wins: number
			d1: number
			d2: number
			d3: number
			d4: number
			d5: number
			d6: number
			current_streak: number
			max_streak: number
			highlight_guess: number | null
		}>
	>`
		WITH finished AS (
			SELECT
				game.day,
				game.status = 'WON' AS won,
				COUNT(guess.id)::int AS guess_count
			FROM "Game" AS game
			LEFT JOIN "Guess" AS guess ON guess."gameId" = game.id
			WHERE game."userId" = ${userId}
				AND game.status IN ('WON', 'COMPLETE')
			GROUP BY game.id, game.day, game.status
		),
		win_groups AS (
			SELECT
				day,
				day - (ROW_NUMBER() OVER (ORDER BY day))::int AS grp
			FROM finished
			WHERE won
		),
		streaks AS (
			SELECT grp, COUNT(*)::int AS len, MAX(day) AS end_day
			FROM win_groups
			GROUP BY grp
		)
		SELECT
			(SELECT COUNT(*)::int FROM finished) AS played,
			(SELECT COUNT(*)::int FROM finished WHERE won) AS wins,
			(SELECT COUNT(*)::int FROM finished WHERE won AND guess_count = 1) AS d1,
			(SELECT COUNT(*)::int FROM finished WHERE won AND guess_count = 2) AS d2,
			(SELECT COUNT(*)::int FROM finished WHERE won AND guess_count = 3) AS d3,
			(SELECT COUNT(*)::int FROM finished WHERE won AND guess_count = 4) AS d4,
			(SELECT COUNT(*)::int FROM finished WHERE won AND guess_count = 5) AS d5,
			(SELECT COUNT(*)::int FROM finished WHERE won AND guess_count = 6) AS d6,
			COALESCE((
				SELECT len
				FROM streaks
				WHERE end_day = CASE
					WHEN EXISTS (
						SELECT 1 FROM finished WHERE day = ${today}::date AND won
					) THEN ${today}::date
					WHEN EXISTS (
						SELECT 1 FROM finished WHERE day = ${today}::date AND NOT won
					) THEN NULL
					ELSE (${today}::date - 1)
				END
			), 0) AS current_streak,
			COALESCE((SELECT MAX(len) FROM streaks), 0) AS max_streak,
			(
				SELECT guess_count
				FROM finished
				WHERE won
				ORDER BY day DESC
				LIMIT 1
			) AS highlight_guess
	`

	let row = rows[0]
	let played = row?.played ?? 0
	let wins = row?.wins ?? 0
	let highlight = highlightGuess === undefined ? (row?.highlight_guess ?? null) : highlightGuess
	if (highlight === 0) highlight = null

	return {
		played,
		winPercent: played === 0 ? 0 : Math.round((wins / played) * 100),
		currentStreak: row?.current_streak ?? 0,
		maxStreak: row?.max_streak ?? 0,
		distribution: [
			row?.d1 ?? 0,
			row?.d2 ?? 0,
			row?.d3 ?? 0,
			row?.d4 ?? 0,
			row?.d5 ?? 0,
			row?.d6 ?? 0,
		],
		highlightGuess: highlight,
	}
}
