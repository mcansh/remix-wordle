import { UnhandledException } from "better-result"
import { expect } from "remix/assert"
import { beforeEach, describe, it } from "remix/test"

import { GameStatus, Prisma } from "#app/generated/prisma/client.ts"
import { LetterState } from "#app/utils/game.ts"
import { assertErr, assertOk } from "#test/helpers.ts"
import { gameDb, resetDbMocks } from "#test/mocks/db.ts"

import {
	createGuess,
	createGuessErrorMessage,
	getFullBoard,
	getGameById,
	getTodaysGame,
	isGameComplete,
} from "./game.ts"
import type { FullGame } from "./game.ts"

function buildGame(overrides: Partial<FullGame> = {}) {
	return {
		id: "game-1",
		createdAt: new Date("2026-05-08T00:00:00.000Z"),
		updatedAt: new Date("2026-05-08T00:00:00.000Z"),
		day: new Date("2026-05-08T00:00:00.000Z"),
		userId: "user-1",
		guesses: [],
		status: GameStatus.IN_PROGRESS,
		word: "apple",
		...overrides,
	}
}

describe("getTodaysGame", () => {
	it("uses the same day for lookup, creation and conflict recovery across UTC midnight", async (t) => {
		resetDbMocks()
		let day = new Date("2026-05-08T00:00:00.000Z")
		let nextDay = new Date("2026-05-09T00:00:00.000Z")
		let currentDay = day
		let winner = buildGame({ day })
		t.mock.method(Date, "UTC", () => currentDay.getTime())
		gameDb.findUnique.mock.mockImplementation(async () => {
			if (currentDay.getTime() === day.getTime()) {
				currentDay = nextDay
				return null
			}
			return winner
		})
		gameDb.create.mock.mockImplementation(async () => {
			throw new Prisma.PrismaClientKnownRequestError("duplicate", {
				code: "P2002",
				clientVersion: "test",
			})
		})

		expect(await getTodaysGame(winner.userId)).toBe(winner)
		expect(gameDb.create.mock.calls[0]?.arguments[0]?.data.day).toEqual(day)
		expect(gameDb.findUnique.mock.calls.map((call) => call.arguments[0]?.where)).toEqual([
			{ userId_day: { userId: winner.userId, day } },
			{ userId_day: { userId: winner.userId, day } },
		])
	})
})

describe("createGuess", () => {
	beforeEach(() => {
		resetDbMocks()
		gameDb.findUnique.mock.mockImplementation(async () => buildGame())
	})

	it("returns GuessLengthError for non-5-letter guesses", async () => {
		let result = await createGuess("user-1", "abc")

		assertErr(result)
		expect(result.error._tag).toBe("GuessLengthError")
		expect(createGuessErrorMessage(result.error)).toBe("You must guess a word of length 5")
		expect(gameDb.update).not.toHaveBeenCalled()
	})

	it("returns InvalidWordError for words not in dictionary", async () => {
		let result = await createGuess("user-1", "zzzzz")

		assertErr(result)
		expect(result.error._tag).toBe("InvalidWordError")
		expect(createGuessErrorMessage(result.error)).toBe("ZZZZZ is not a valid word")
		expect(gameDb.update).not.toHaveBeenCalled()
	})

	it("maps Prisma P2002 to DuplicateGuessError", async (t) => {
		let prismaError = new Prisma.PrismaClientKnownRequestError("duplicate", {
			code: "P2002",
			clientVersion: "test",
		})
		gameDb.update.mock.mockImplementation(async () => {
			throw prismaError
		})
		t.mock.method(console, "error", () => undefined)

		let result = await createGuess("user-1", "apple")

		assertErr(result)
		expect(result.error._tag).toBe("DuplicateGuessError")
		expect(createGuessErrorMessage(result.error)).toBe('You already guessed "APPLE"')
		expect(console.error).toHaveBeenCalled()
	})

	it("maps generic errors to CreateGuessFailedError", async (t) => {
		gameDb.update.mock.mockImplementation(async () => {
			throw new Error("database unavailable")
		})
		t.mock.method(console, "error", () => undefined)

		let result = await createGuess("user-1", "apple")

		assertErr(result)
		expect(result.error._tag).toBe("CreateGuessFailedError")
		expect(createGuessErrorMessage(result.error)).toBe("database unavailable")
		expect(console.error).toHaveBeenCalled()
	})

	it("returns GameAlreadyCompleteError when the game is complete", async () => {
		gameDb.findUnique.mock.mockImplementation(async () =>
			buildGame({ status: GameStatus.COMPLETE }),
		)

		let result = await createGuess("user-1", "apple")

		assertErr(result)
		expect(result.error._tag).toBe("GameAlreadyCompleteError")
		expect(createGuessErrorMessage(result.error)).toBe("Game is already complete")
		expect(gameDb.update).not.toHaveBeenCalled()
	})

	it("returns ok and marks game won when guess matches word", async () => {
		gameDb.findUnique.mock.mockImplementation(async () => buildGame({ word: "apple", guesses: [] }))
		gameDb.update.mock.mockImplementation(async () => undefined)

		let result = await createGuess("user-1", "apple")

		assertOk(result)
		expect(gameDb.update.mock.calls[0]?.arguments[0]?.data.status).toBe(GameStatus.WON)
	})

	it("returns ok and marks game in progress for non-final miss", async () => {
		gameDb.findUnique.mock.mockImplementation(async () =>
			buildGame({ word: "apple", guesses: [{ guess: "baker" }] }),
		)
		gameDb.update.mock.mockImplementation(async () => undefined)

		let result = await createGuess("user-1", "candy")

		assertOk(result)
		expect(gameDb.update.mock.calls[0]?.arguments[0]?.data.status).toBe(GameStatus.IN_PROGRESS)
	})

	it("returns ok and marks game complete on final non-winning guess", async () => {
		gameDb.findUnique.mock.mockImplementation(async () =>
			buildGame({
				word: "apple",
				guesses: [
					{ guess: "baker" },
					{ guess: "candy" },
					{ guess: "delta" },
					{ guess: "eagle" },
					{ guess: "fable" },
				],
			}),
		)
		gameDb.update.mock.mockImplementation(async () => undefined)

		let result = await createGuess("user-1", "grape")

		assertOk(result)
		expect(gameDb.update.mock.calls[0]?.arguments[0]?.data.status).toBe(GameStatus.COMPLETE)
	})
})

describe("getGameById", () => {
	beforeEach(() => {
		resetDbMocks()
	})

	it("returns GameNotFoundError when game does not exist", async () => {
		gameDb.findFirst.mock.mockImplementation(async () => null)

		let result = await getGameById("missing-game", "user-1")

		assertErr(result)
		expect(result.error._tag).toBe("GameNotFoundError")
		expect(result.error.message).toBe("Game not found")
		expect(result.error.gameId).toBe("missing-game")
	})

	it("returns GameNotFoundError when the game belongs to another user", async () => {
		let game = await gameDb.create({
			data: { userId: "user-2", word: "apple", status: GameStatus.WON },
		})

		let result = await getGameById(game.id, "user-1")

		assertErr(result)
		expect(result.error._tag).toBe("GameNotFoundError")
		expect(result.error.gameId).toBe(game.id)
	})

	it("returns board when game exists", async () => {
		gameDb.findFirst.mock.mockImplementation(async () =>
			buildGame({
				guesses: [{ guess: "apple" }, { guess: "baker" }],
				status: GameStatus.IN_PROGRESS,
				word: "apple",
			}),
		)

		let result = await getGameById("game-1", "user-1")

		assertOk(result)
		expect(result.value.id).toBe("game-1")
		expect(result.value.currentGuess).toBe(2)
		expect(result.value.guesses).toHaveLength(6)
		expect(result.value.guesses[0]?.letters).toHaveLength(5)
	})
})

describe("createGuessErrorMessage", () => {
	it("returns unknown error fallback for UnhandledException", () => {
		let error = new UnhandledException({ cause: "boom" })
		expect(createGuessErrorMessage(error)).toContain("Unhandled exception")
	})
})

describe("getFullBoard", () => {
	it("shows the played guess and blank rows through the sixth guess", () => {
		let board = getFullBoard(
			buildGame({
				word: "apple",
				guesses: [{ guess: "papal" }],
				status: GameStatus.IN_PROGRESS,
			}),
		)

		expect(board.guesses).toHaveLength(6)
		expect(board.currentGuess).toBe(1)
		expect(board.guesses[0]?.letters.map(({ letter, state }) => ({ letter, state }))).toEqual([
			{ letter: "p", state: LetterState.Present },
			{ letter: "a", state: LetterState.Present },
			{ letter: "p", state: LetterState.Match },
			{ letter: "a", state: LetterState.Miss },
			{ letter: "l", state: LetterState.Present },
		])

		for (let row of board.guesses.slice(1)) {
			expect(row.letters.map(({ letter, state }) => ({ letter, state }))).toEqual([
				{ letter: "", state: LetterState.Blank },
				{ letter: "", state: LetterState.Blank },
				{ letter: "", state: LetterState.Blank },
				{ letter: "", state: LetterState.Blank },
				{ letter: "", state: LetterState.Blank },
			])
		}
	})
})

describe("isGameComplete", () => {
	it("is true for a won or complete game and false while guesses remain", () => {
		expect(isGameComplete(GameStatus.WON)).toBe(true)
		expect(isGameComplete(GameStatus.COMPLETE)).toBe(true)
		expect(isGameComplete(GameStatus.EMPTY)).toBe(false)
		expect(isGameComplete(GameStatus.IN_PROGRESS)).toBe(false)
	})
})
