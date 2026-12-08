import { expect } from "remix/assert"
import { afterAll, it } from "remix/test"

import { GameStatus } from "#app/generated/prisma/client.ts"
import { createGuess, gameDay, getTodaysGame } from "#app/models/game.ts"
import { db, redis } from "#app/utils/db.ts"
import { resetDbMocks } from "#test/mocks/db.ts"

const WORDS = ["baker", "candy", "delta", "eagle", "fable", "grape", "happy", "honey"]
const userIds: Array<string> = []

redis.disconnect()

afterAll(async () => {
	try {
		if (process.env.WORDLE_POSTGRES_TEST === "1") {
			await db.user.deleteMany({ where: { id: { in: userIds } } })
		}
	} finally {
		await db.$disconnect()
	}
})

async function createUser() {
	let id = crypto.randomUUID()

	let user = await db.user.create({
		data: {
			username: `race-${id}`,
			email: `race-${id}@example.test`,
			password: "test-password",
		},
	})
	userIds.push(user.id)
	return user
}

it("concurrent guesses cannot exceed six or replace a win with in progress", async () => {
	resetDbMocks()
	let user = await createUser()

	await db.game.create({
		data: {
			userId: user.id,
			word: "apple",
			status: GameStatus.EMPTY,
			day: gameDay(new Date()),
		},
	})

	let results = await Promise.all(WORDS.map((word) => createGuess(user.id, word)))
	let stored = await db.game.findFirstOrThrow({
		where: { userId: user.id },
		include: { guesses: true },
	})

	expect(stored.guesses).toHaveLength(6)
	expect(stored.status).toBe(GameStatus.COMPLETE)
	expect(results.filter((result) => result.isOk())).toHaveLength(6)

	await db.game.update({
		where: { id: stored.id },
		data: {
			status: GameStatus.EMPTY,
			guesses: { deleteMany: {} },
		},
	})

	let raced = await Promise.all([createGuess(user.id, "apple"), createGuess(user.id, "baker")])
	let finished = await db.game.findUniqueOrThrow({
		where: { id: stored.id },
		include: { guesses: true },
	})
	expect(raced[0]?.isOk()).toBe(true)
	expect(finished.guesses.some((guess) => guess.guess === "apple")).toBe(true)
	expect(raced.filter((result) => result.isOk()).length).toBe(finished.guesses.length)
	expect(finished.status).toBe(GameStatus.WON)
})

it("concurrent callers share one game for the user and day", async () => {
	resetDbMocks()
	let user = await createUser()
	let games = await Promise.all([getTodaysGame(user.id), getTodaysGame(user.id)])
	let count = await db.game.count({ where: { userId: user.id } })

	expect(games[0]?.id).toBe(games[1]?.id)
	expect(count).toBe(1)
})
