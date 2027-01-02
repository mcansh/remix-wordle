import { expect } from "remix/assert"
import { beforeEach, describe, it } from "remix/test"

import { TOTAL_GUESSES } from "#app/constants.ts"
import { gameDay, gameDayKey } from "#app/models/game.ts"
import { computePlayerStats, loadPlayerStats, mostCommonGuesses } from "#app/models/stats.ts"
import type { FinishedGame } from "#app/models/stats.ts"
import { gameDb, resetDbMocks } from "#test/mocks/db.ts"

function finished(dayKey: string, won: boolean, guessCount = 1): FinishedGame {
	return { dayKey, won, guessCount }
}

describe("game day key", () => {
	it("uses the UTC calendar day", () => {
		let now = new Date("2026-05-08T15:30:00.000Z")

		expect(gameDay(now).toISOString()).toBe("2026-05-08T00:00:00.000Z")
		expect(gameDayKey(now)).toBe("2026-05-08")
		expect(gameDayKey(gameDay(now))).toBe("2026-05-08")
	})
})

describe("computePlayerStats", () => {
	it("counts each possible win in its own guess bucket", () => {
		let today = "2026-05-03"
		for (let count = 1; count <= TOTAL_GUESSES; count++) {
			let { distribution } = computePlayerStats([finished(today, true, count)], today, null)
			expect(distribution).toHaveLength(TOTAL_GUESSES)
			expect(distribution[count - 1]).toBe(1)
			expect(distribution.reduce((sum, wins) => sum + wins, 0)).toBe(1)
		}
	})

	it("resets the current streak across a missed day and keeps each win in the distribution", () => {
		let stats = computePlayerStats(
			[finished("2026-05-03", true, 4), finished("2026-05-01", true, 2)],
			"2026-05-03",
			4,
		)

		expect(stats.currentStreak).toBe(1)
		expect(stats.maxStreak).toBe(1)
		expect(stats.played).toBe(2)
		expect(stats.winPercent).toBe(100)
		expect(stats.distribution).toEqual([0, 1, 0, 1, 0, 0])
		expect(stats.highlightGuess).toBe(4)
	})

	it("resets the current streak on a loss and keeps the longer earlier run as the max", () => {
		let stats = computePlayerStats(
			[
				finished("2026-05-01", true),
				finished("2026-05-02", true),
				finished("2026-05-03", true),
				finished("2026-05-04", false, 6),
				finished("2026-05-05", true, 2),
			],
			"2026-05-05",
			2,
		)

		expect(stats.currentStreak).toBe(1)
		expect(stats.maxStreak).toBe(3)
		expect(stats.winPercent).toBe(80)
		expect(stats.distribution[0]).toBe(3)
		expect(stats.distribution[1]).toBe(1)
		expect(stats.distribution[5]).toBe(0)
	})

	it("does not break the current streak when today has not been played", () => {
		let stats = computePlayerStats(
			[finished("2026-05-01", true), finished("2026-05-02", true), finished("2026-05-03", true)],
			"2026-05-04",
			null,
		)

		expect(stats.currentStreak).toBe(3)
		expect(stats.maxStreak).toBe(3)
	})

	it("resets when the previous day was missed and today has not been played", () => {
		let stats = computePlayerStats(
			[finished("2026-05-01", true), finished("2026-05-02", true)],
			"2026-05-04",
			null,
		)

		expect(stats.currentStreak).toBe(0)
		expect(stats.maxStreak).toBe(2)
	})

	it("resets the current streak when today is a loss", () => {
		let stats = computePlayerStats(
			[finished("2026-05-01", true), finished("2026-05-02", true), finished("2026-05-03", false)],
			"2026-05-03",
			null,
		)

		expect(stats.currentStreak).toBe(0)
		expect(stats.maxStreak).toBe(2)
	})

	it("names every bucket tied for the most wins, and none when every bucket is empty", () => {
		expect(mostCommonGuesses([0, 0, 6, 8, 8, 14])).toEqual([6])
		expect(mostCommonGuesses([0, 2, 0, 0, 2, 0])).toEqual([2, 5])
		expect(mostCommonGuesses([1, 1, 1, 1, 1, 1])).toEqual([1, 2, 3, 4, 5, 6])
		expect(mostCommonGuesses([0, 0, 0, 0, 0, 0])).toEqual([])
	})

	it("counts a won game with no placeable guess in the win percentage only", () => {
		let stats = computePlayerStats(
			[
				finished("2026-05-01", true, 0),
				finished("2026-05-02", true, 7),
				finished("2026-05-03", true, 3),
				finished("2026-05-04", false, 6),
			],
			"2026-05-04",
			null,
		)

		expect(stats.played).toBe(4)
		expect(stats.winPercent).toBe(75)
		expect(stats.distribution).toEqual([0, 0, 1, 0, 0, 0])
		expect(stats.distribution.reduce((sum, count) => sum + count, 0)).toBe(1)
	})

	it("counts a win with no recorded guesses without adding a distribution bucket", () => {
		let stats = computePlayerStats([finished("2026-05-03", true, 0)], "2026-05-03", 0)

		expect(stats.played).toBe(1)
		expect(stats.winPercent).toBe(100)
		expect(stats.currentStreak).toBe(1)
		expect(stats.distribution).toEqual([0, 0, 0, 0, 0, 0])
		expect(stats.highlightGuess).toBe(0)
	})

	it("returns zeros when the player has no finished games", () => {
		let stats = computePlayerStats([], "2026-05-01", null)

		expect(stats.played).toBe(0)
		expect(stats.winPercent).toBe(0)
		expect(stats.currentStreak).toBe(0)
		expect(stats.maxStreak).toBe(0)
		expect(stats.distribution).toEqual([0, 0, 0, 0, 0, 0])
		expect(stats.highlightGuess).toBeNull()
	})
})

describe("loadPlayerStats", () => {
	beforeEach(() => {
		resetDbMocks()
	})

	it("ignores today's unfinished game so the current streak stays intact", async () => {
		let now = new Date("2026-05-08T12:00:00.000Z")
		let yesterday = new Date("2026-05-07T12:00:00.000Z")

		await gameDb.create({
			data: {
				userId: "user-1",
				word: "apple",
				status: "WON",
				createdAt: yesterday,
				guesses: [{ guess: "crane" }, { guess: "apple" }],
			},
		})
		await gameDb.create({
			data: {
				userId: "user-1",
				word: "other",
				status: "IN_PROGRESS",
				createdAt: now,
				guesses: [{ guess: "baker" }],
			},
		})

		let stats = await loadPlayerStats("user-1", now, null)

		expect(stats.played).toBe(1)
		expect(stats.currentStreak).toBe(1)
		expect(stats.maxStreak).toBe(1)
		expect(stats.distribution).toEqual([0, 1, 0, 0, 0, 0])
		expect(stats.highlightGuess).toBeNull()
	})

	it("counts consecutive game days when both games were created after UTC midnight", async () => {
		let createdAt = new Date("2026-05-08T00:00:01.000Z")
		for (let day of [new Date("2026-05-07"), new Date("2026-05-08")]) {
			await gameDb.create({
				data: {
					userId: "user-1",
					word: "apple",
					status: "WON",
					day,
					createdAt,
					guesses: [{ guess: "apple" }],
				},
			})
		}

		let stats = await loadPlayerStats("user-1", createdAt)

		expect(stats.currentStreak).toBe(2)
		expect(stats.maxStreak).toBe(2)
	})

	it("highlights the latest win when the caller does not pass a guess", async () => {
		let older = new Date("2026-05-05T12:00:00.000Z")
		let newer = new Date("2026-05-07T12:00:00.000Z")

		await gameDb.create({
			data: {
				userId: "user-1",
				word: "apple",
				status: "WON",
				createdAt: older,
				guesses: [{ guess: "a" }, { guess: "b" }, { guess: "c" }, { guess: "d" }],
			},
		})
		await gameDb.create({
			data: {
				userId: "user-1",
				word: "apple",
				status: "WON",
				createdAt: newer,
				guesses: [{ guess: "crane" }, { guess: "apple" }],
			},
		})

		let stats = await loadPlayerStats("user-1", new Date("2026-05-08T12:00:00.000Z"))

		expect(stats.highlightGuess).toBe(2)
	})
})
