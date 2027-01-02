import { expect } from "remix/assert"
import { afterAll, beforeAll, describe, it } from "remix/test"

import { HISTORY_PAGE_SIZE } from "#app/controllers/history/controller.tsx"
import { GameStatus, Prisma } from "#app/generated/prisma/client.ts"
import { gameDay, gameDayKey } from "#app/models/game.ts"
import { computePlayerStats, loadPlayerStats } from "#app/models/stats.ts"
import type { FinishedGame } from "#app/models/stats.ts"
import { createUser, getUserByEmail, getUserByUsername } from "#app/models/user.ts"
import { router } from "#app/router.ts"
import { db, redis } from "#app/utils/db.ts"
import { login, requestWithSession } from "#test/helpers.ts"

const enabled = process.env.WORDLE_POSTGRES_TEST === "1"
const userIds: Array<string> = []

function skipUnlessPostgres() {
	return !enabled
}

async function makeUser(label: string) {
	let id = crypto.randomUUID()
	let user = await createUser({
		username: `${label}-${id.slice(0, 8)}`,
		email: `${label}-${id}@example.test`,
		password: "supersecretpassword",
	})
	userIds.push(user.id)
	return user
}

describe("postgres database paths", () => {
	beforeAll(() => {
		if (!enabled) return
	})

	afterAll(async () => {
		if (!enabled) return
		await db.user.deleteMany({ where: { id: { in: userIds } } })
		await db.$disconnect()
		redis.disconnect()
	})

	it("stores a mixed-case registration in lowercase and finds it on login lookup", async () => {
		if (skipUnlessPostgres()) return
		let id = crypto.randomUUID()
		let user = await createUser({
			username: `Case-${id.slice(0, 8)}`,
			email: `Case-${id}@Example.TEST`,
			password: "supersecretpassword",
		})
		userIds.push(user.id)

		expect(user.email).toBe(`case-${id}@example.test`)
		let found = await getUserByEmail(`CASE-${id}@example.test`)
		expect(found?.id).toBe(user.id)
	})

	it("rejects a second account whose email differs only by case", async () => {
		if (skipUnlessPostgres()) return
		let user = await makeUser("dupe")
		let failed = false
		try {
			await createUser({
				username: `other-${crypto.randomUUID().slice(0, 8)}`,
				email: user.email.toUpperCase(),
				password: "supersecretpassword",
			})
		} catch (error) {
			failed = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
		}
		expect(failed).toBe(true)
		expect(await db.user.count({ where: { email: user.email } })).toBe(1)
	})

	it("maps a concurrent duplicate register to the duplicate-account response", async () => {
		if (skipUnlessPostgres()) return
		let id = crypto.randomUUID()
		let email = `race-${id}@example.test`
		let body = (username: string) =>
			new URLSearchParams({
				email,
				username,
				password: "supersecretpassword",
			})

		let [first, second] = await Promise.all([
			router.fetch("https://wordle.mcan.sh/register", {
				method: "POST",
				body: body(`race-a-${id.slice(0, 6)}`),
				redirect: "manual",
			}),
			router.fetch("https://wordle.mcan.sh/register", {
				method: "POST",
				body: body(`race-b-${id.slice(0, 6)}`),
				redirect: "manual",
			}),
		])

		let statuses = [first.status, second.status].sort()
		expect(statuses).toEqual([302, 302])
		let locations = [first.headers.get("Location"), second.headers.get("Location")]
		expect(locations.some((location) => location === "/")).toBe(true)
		expect(locations.some((location) => location?.startsWith("/register"))).toBe(true)
		let stored = await db.user.findMany({ where: { email } })
		expect(stored).toHaveLength(1)
		userIds.push(stored[0]!.id)
	})

	it("has a valid Guess index that leads with gameId", async () => {
		if (skipUnlessPostgres()) return
		let rows = await db.$queryRaw<Array<{ indisvalid: boolean; first_key: string }>>`
			SELECT idx.indisvalid, attr.attname AS first_key
			FROM pg_index AS idx
			JOIN pg_class AS cls ON cls.oid = idx.indexrelid
			JOIN pg_attribute AS attr
				ON attr.attrelid = idx.indrelid
				AND attr.attnum = idx.indkey[0]
			WHERE cls.relname = 'Guess_gameId_idx'
		`
		expect(rows).toHaveLength(1)
		expect(rows[0]?.indisvalid).toBe(true)
		expect(rows[0]?.first_key).toBe("gameId")
	})

	it("returns the same stats numbers as the in-memory calculator", async () => {
		if (skipUnlessPostgres()) return
		let user = await makeUser("stats")
		let days = [
			{ day: "2026-05-01", status: GameStatus.WON, guesses: ["crane", "apple"] },
			{
				day: "2026-05-02",
				status: GameStatus.COMPLETE,
				guesses: ["baker", "candy", "delta", "eagle", "fable", "grape"],
			},
			{ day: "2026-05-03", status: GameStatus.WON, guesses: ["apple"] },
		]
		let finished: Array<FinishedGame> = []
		for (let entry of days) {
			await db.game.create({
				data: {
					userId: user.id,
					day: new Date(`${entry.day}T00:00:00.000Z`),
					word: "apple",
					status: entry.status,
					guesses: { create: entry.guesses.map((guess) => ({ guess })) },
				},
			})
			finished.push({
				dayKey: entry.day,
				won: entry.status === GameStatus.WON,
				guessCount: entry.guesses.length,
			})
		}

		let now = new Date("2026-05-03T12:00:00.000Z")
		let loaded = await loadPlayerStats(user.id, now)
		let expected = computePlayerStats(finished, gameDayKey(now), 1)
		expect(loaded).toEqual(expected)
	})

	it("caps the history query and keeps a stable day order", async () => {
		if (skipUnlessPostgres()) return
		let user = await makeUser("history")
		for (let index = 0; index < HISTORY_PAGE_SIZE + 2; index += 1) {
			let day = new Date(Date.UTC(2026, 0, 1 + index))
			await db.game.create({
				data: {
					userId: user.id,
					day,
					word: "apple",
					status: GameStatus.COMPLETE,
					guesses: {
						create: ["baker", "candy", "delta", "eagle", "fable", "grape"].map((guess) => ({
							guess,
						})),
					},
				},
			})
		}

		let sessionId = await login(router, user.email, "supersecretpassword")
		let first = await router.fetch(requestWithSession("https://wordle.mcan.sh/history", sessionId))
		let html = await first.text()
		expect(first.status).toBe(200)
		expect(html.includes("Next")).toBe(true)
		let viewCount = html.split("View").length - 1
		expect(viewCount).toBe(HISTORY_PAGE_SIZE)

		let second = await router.fetch(
			requestWithSession("https://wordle.mcan.sh/history?page=2", sessionId),
		)
		let secondHtml = await second.text()
		expect(secondHtml.split("View").length - 1).toBe(2)
	})

	it("finds a username case-insensitively without treating _ as a wildcard", async () => {
		if (skipUnlessPostgres()) return
		let user = await makeUser("alex1")
		expect(await getUserByUsername(user.username.toUpperCase())).toMatchObject({ id: user.id })
		expect(await getUserByUsername(user.username.replace(/.$/, "_"))).toBeNull()
	})

	it("rejects a guess that is not five lowercase letters", async () => {
		if (skipUnlessPostgres()) return
		let user = await makeUser("check")
		let game = await db.game.create({
			data: {
				userId: user.id,
				day: gameDay(new Date()),
				word: "apple",
				status: GameStatus.EMPTY,
			},
		})
		await db.$transaction([
			db.guess.create({ data: { gameId: game.id, guess: "baker" } }),
			db.game.update({ where: { id: game.id }, data: { status: GameStatus.IN_PROGRESS } }),
		])
		let message = ""
		try {
			await db.guess.create({
				data: { gameId: game.id, guess: "TOOLONG" },
			})
		} catch (error) {
			message = error instanceof Error ? error.message : String(error)
		}
		expect(message.includes("Guess_guess_format")).toBe(true)
	})

	it("rejects a seventh guess even when two inserts race", async () => {
		if (skipUnlessPostgres()) return
		let user = await makeUser("cap")
		let game = await db.game.create({
			data: {
				userId: user.id,
				day: gameDay(new Date()),
				word: "apple",
				status: GameStatus.COMPLETE,
			},
		})
		for (let guess of ["baker", "crane", "delta", "eagle", "fable"]) {
			await db.guess.create({ data: { gameId: game.id, guess } })
		}
		let results = await Promise.allSettled([
			db.guess.create({ data: { gameId: game.id, guess: "grape" } }),
			db.guess.create({ data: { gameId: game.id, guess: "hatch" } }),
		])
		expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1)
		let rejected = results.find((result) => result.status === "rejected")
		let message = rejected?.status === "rejected" ? String(rejected.reason) : ""
		expect(message.includes("more than six guesses")).toBe(true)
		expect(await db.guess.count({ where: { gameId: game.id } })).toBe(6)
	})

	it("commits two valid guesses that start together", async () => {
		if (skipUnlessPostgres()) return
		let user = await makeUser("pair")
		let game = await db.game.create({
			data: {
				userId: user.id,
				day: gameDay(new Date()),
				word: "apple",
				status: GameStatus.EMPTY,
			},
		})
		await db.$transaction([
			db.guess.create({ data: { gameId: game.id, guess: "baker" } }),
			db.game.update({ where: { id: game.id }, data: { status: GameStatus.IN_PROGRESS } }),
		])
		await Promise.all([
			db.guess.create({ data: { gameId: game.id, guess: "crane" } }),
			db.guess.create({ data: { gameId: game.id, guess: "delta" } }),
		])
		expect(await db.guess.count({ where: { gameId: game.id } })).toBe(3)
	})
})
