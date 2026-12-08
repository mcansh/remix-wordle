import { Result, TaggedError, UnhandledException } from "better-result"

import { WORD_LENGTH } from "#app/constants.ts"
import type { Game, User } from "#app/generated/prisma/client.ts"
import { GameStatus, Prisma } from "#app/generated/prisma/client.ts"
import { db } from "#app/utils/db.ts"
import type { ComputedGuess } from "#app/utils/game.ts"
import {
	computeGuess,
	createEmptyLetter,
	getRandomWord,
	isValidWord,
	keyboardWithStatus,
	LetterState,
} from "#app/utils/game.ts"

const TOTAL_GUESSES = 6

class GameAlreadyCompleteError extends TaggedError("GameAlreadyCompleteError")<{
	message: string
}>() {}

class GuessLengthError extends TaggedError("GuessLengthError")<{
	message: string
}>() {}

class InvalidWordError extends TaggedError("InvalidWordError")<{
	message: string
}>() {}

class DuplicateGuessError extends TaggedError("DuplicateGuessError")<{
	message: string
}>() {}

class CreateGuessFailedError extends TaggedError("CreateGuessFailedError")<{
	message: string
	cause?: unknown
}>() {}

class GameNotFoundError extends TaggedError("GameNotFoundError")<{
	message: string
	gameId: string
}>() {}

const FULL_GAME_SELECT = {
	id: true,
	createdAt: true,
	updatedAt: true,
	day: true,
	guesses: {
		orderBy: { createdAt: "asc" },
		select: { guess: true },
	},
	status: true,
	word: true,
} satisfies Prisma.GameSelect

export type FullGame = Prisma.GameGetPayload<{ select: typeof FULL_GAME_SELECT }>

export function gameDay(now: Date) {
	return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
}

export function gameDayKey(now: Date) {
	let day = gameDay(now)
	let year = String(day.getUTCFullYear()).padStart(4, "0")
	let month = String(day.getUTCMonth() + 1).padStart(2, "0")
	let date = String(day.getUTCDate()).padStart(2, "0")
	return `${year}-${month}-${date}`
}

export function getTodayRange(now: Date) {
	let start = gameDay(now)
	let end = new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1)
	return { start, end }
}

export function statusAfterGuess(previousGuesses: Array<string>, guess: string, answer: string) {
	let won = computeGuess(guess, answer).every((letter) => letter.state === LetterState.Match)

	if (won) return GameStatus.WON
	if (previousGuesses.length + 1 >= TOTAL_GUESSES) return GameStatus.COMPLETE

	return GameStatus.IN_PROGRESS
}

export async function getTodaysGame(userId: User["id"]): Promise<FullGame> {
	let day = gameDay(new Date())
	let existing = await db.game.findUnique({
		select: FULL_GAME_SELECT,
		where: { userId_day: { userId, day } },
	})

	if (existing) return existing

	try {
		return await createGame(userId, day)
	} catch (error) {
		if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
			let game = await db.game.findUnique({
				select: FULL_GAME_SELECT,
				where: { userId_day: { userId, day } },
			})

			if (game) return game
		}

		throw error
	}
}

export type GameBoard = ReturnType<typeof getFullBoard>

export function getFullBoard(game: FullGame) {
	let fillerGuessesToMake = TOTAL_GUESSES - game.guesses.length
	let fillerGuesses = Array.from({
		length: fillerGuessesToMake,
	}).map((): { letters: Array<ComputedGuess> } => ({
		letters: Array.from({ length: WORD_LENGTH }).map(() => createEmptyLetter()),
	}))

	let computedGuesses: Array<{ letters: Array<ComputedGuess> }> = game.guesses.flatMap((guess) => {
		let computed = computeGuess(guess.guess, game.word)
		return {
			letters: computed,
		}
	})

	let guesses: Array<{ letters: Array<ComputedGuess> }> = [...computedGuesses, ...fillerGuesses]

	let currentGuess = game.guesses.length

	return {
		currentGuess,
		...game,
		guesses,
		keyboardWithStatus: keyboardWithStatus(guesses),
	}
}

export async function createGame(userId: User["id"], day = gameDay(new Date())): Promise<FullGame> {
	let game = await db.game.create({
		data: {
			userId,
			day,
			word: getRandomWord(),
			status: GameStatus.EMPTY,
		},
		select: FULL_GAME_SELECT,
	})

	return game
}

export type CreateGuessError =
	| GameAlreadyCompleteError
	| GuessLengthError
	| InvalidWordError
	| DuplicateGuessError
	| CreateGuessFailedError
	| UnhandledException

export async function createGuess(
	userId: User["id"],
	guessedWord: string,
): Promise<Result<void, CreateGuessError>> {
	let game = await getTodaysGame(userId)

	if (game.guesses.length >= TOTAL_GUESSES || isGameComplete(game.status)) {
		return Result.err(new GameAlreadyCompleteError({ message: "Game is already complete" }))
	}

	if (guessedWord.length !== WORD_LENGTH) {
		return Result.err(
			new GuessLengthError({ message: `You must guess a word of length ${WORD_LENGTH}` }),
		)
	}

	if (!isValidWord(guessedWord)) {
		return Result.err(
			new InvalidWordError({ message: `${guessedWord.toUpperCase()} is not a valid word` }),
		)
	}

	let result = await Result.tryPromise({
		try: () =>
			db.$transaction(async (tx) => {
				await tx.$queryRaw`SELECT id FROM "Game" WHERE id = ${game.id} FOR UPDATE`
				let fresh = await tx.game.findUnique({
					where: { id: game.id },
					select: FULL_GAME_SELECT,
				})

				if (!fresh) {
					throw new GameNotFoundError({ message: "Game not found", gameId: game.id })
				}

				if (fresh.guesses.length >= TOTAL_GUESSES || isGameComplete(fresh.status)) {
					throw new GameAlreadyCompleteError({ message: "Game is already complete" })
				}

				if (fresh.guesses.some((entry) => entry.guess === guessedWord)) {
					throw new DuplicateGuessError({
						message: `You already guessed "${guessedWord.toUpperCase()}"`,
					})
				}

				await tx.game.update({
					where: { id: fresh.id },
					data: {
						guesses: { create: { guess: guessedWord } },
						status: statusAfterGuess(
							fresh.guesses.map((entry) => entry.guess),
							guessedWord,
							fresh.word,
						),
					},
				})
			}),
		catch: (error) => {
			if (error instanceof GameAlreadyCompleteError || error instanceof DuplicateGuessError) {
				return error
			}

			if (error instanceof GameNotFoundError) {
				return new CreateGuessFailedError({ message: error.message, cause: error })
			}

			if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
				return new DuplicateGuessError({
					message: `You already guessed "${guessedWord.toUpperCase()}"`,
				})
			}

			if (error instanceof Error) {
				return new CreateGuessFailedError({ message: error.message, cause: error })
			}

			return new UnhandledException({ cause: error })
		},
	})

	if (result.isErr()) {
		console.error(result.error)
	}

	return result
}

export function createGuessErrorMessage(error: CreateGuessError): string {
	if ("message" in error && typeof error.message === "string" && error.message.length > 0) {
		return error.message
	}

	if (error instanceof UnhandledException) {
		return "An unknown error occurred"
	}

	return "An unknown error occurred"
}

export type GetGameByIdError = GameNotFoundError

export async function getGameById(
	id: Game["id"],
	userId: User["id"],
): Promise<Result<GameBoard, GetGameByIdError>> {
	let game = await db.game.findFirst({
		select: FULL_GAME_SELECT,
		where: { id, userId },
	})

	if (!game) {
		return Result.err(new GameNotFoundError({ message: "Game not found", gameId: id }))
	}

	return Result.ok(getFullBoard(game))
}

export function isGameComplete(status: GameStatus) {
	return ["WON", "COMPLETE"].includes(status)
}
