import { execFile } from "node:child_process"
import { promisify } from "node:util"

import { PrismaPg } from "@prisma/adapter-pg"
import { expect } from "remix/assert"
import { afterAll, describe, it } from "remix/test"

import { PrismaClient } from "#app/generated/prisma/client.ts"

const execFileAsync = promisify(execFile)
const enabled = process.env.WORDLE_POSTGRES_TEST === "1"
const databaseName = `remix_wordle_prodshape_${crypto.randomUUID().replaceAll("-", "")}`
let createdDatabase = false

const appliedMigrations = [
	"20220720180130_init",
	"20220725164240_cascade_delete_unique_check_in_db",
	"20261129012000_unique_game_per_user_day",
]

const newMigrations = [
	"20270102160000_normalize_user_identity",
	"20270102161000_user_email_lower_unique",
	"20270102162000_user_username_lower_unique",
	"20270102162500_normalize_identity_writes",
	"20270102163000_guess_game_id_idx",
	"20270102163500_assert_concurrent_indexes",
	"20270102164000_row_checks_not_valid",
	"20270102165000_validate_row_checks",
	"20270102166000_game_status_guess_cap",
]

type Snapshot = {
	users: string
	games: string
	guesses: string
}

function databaseUrl(name: string) {
	let raw = process.env.DATABASE_URL
	if (raw == null || raw === "") throw new Error("DATABASE_URL is required")
	let url = new URL(raw)
	url.pathname = `/${name}`
	return url.toString()
}

function clientFor(name: string) {
	return new PrismaClient({
		adapter: new PrismaPg({ connectionString: databaseUrl(name) }),
	})
}

async function run(command: string, args: Array<string>, url: string) {
	let result = await execFileAsync(command, args, {
		cwd: process.cwd(),
		env: { ...process.env, DATABASE_URL: url },
		maxBuffer: 10 * 1024 * 1024,
	})
	return `${result.stdout}${result.stderr}`
}

async function snapshot(db: PrismaClient): Promise<Snapshot> {
	let users = await db.$queryRaw<Array<{ row: string }>>`
		SELECT md5(string_agg(id || username || email || password, ',' ORDER BY id)) AS row
		FROM "User"
	`
	let games = await db.$queryRaw<Array<{ row: string }>>`
		SELECT md5(string_agg(
			id || "userId" || word || status::text || day::text || "createdAt"::text || "updatedAt"::text,
			',' ORDER BY id
		)) AS row
		FROM "Game"
	`
	let guesses = await db.$queryRaw<Array<{ row: string }>>`
		SELECT md5(string_agg(id || "gameId" || guess, ',' ORDER BY id)) AS row
		FROM "Guess"
	`
	return {
		users: users[0]?.row ?? "",
		games: games[0]?.row ?? "",
		guesses: guesses[0]?.row ?? "",
	}
}

async function seedProdShape(db: PrismaClient) {
	for (let index = 0; index < 9; index += 1) {
		let id = `cluser${String(index).padStart(18, "0")}`
		await db.$executeRaw`
			INSERT INTO "User" (id, username, email, password, "createdAt", "updatedAt")
			VALUES (
				${id},
				${`player${index}`},
				${`player${index}@example.com`},
				${"hash"},
				${new Date("2024-01-01T00:00:00.000Z")},
				${new Date("2024-01-01T00:00:00.000Z")}
			)
		`
	}

	let gameIndex = 0
	let guessIndex = 0
	let dayOffset = 0

	async function addGame(
		userIndex: number,
		status: "EMPTY" | "IN_PROGRESS" | "COMPLETE" | "WON",
		guesses: Array<string>,
	) {
		let userId = `cluser${String(userIndex).padStart(18, "0")}`
		let gameId = `clgame${String(gameIndex).padStart(18, "0")}`
		let day = new Date(Date.UTC(2024, 0, 1 + dayOffset))
		dayOffset += 1
		gameIndex += 1
		await db.$executeRaw`
			INSERT INTO "Game" (id, "createdAt", "updatedAt", day, "userId", word, status)
			VALUES (
				${gameId},
				${day},
				${day},
				${day},
				${userId},
				${"apple"},
				${status}::"GameStatus"
			)
		`
		for (let guess of guesses) {
			let guessId = `clguess${String(guessIndex).padStart(17, "0")}`
			guessIndex += 1
			await db.$executeRaw`
				INSERT INTO "Guess" (id, "createdAt", "updatedAt", "gameId", guess)
				VALUES (${guessId}, ${day}, ${day}, ${gameId}, ${guess})
			`
		}
	}

	let legacyWins = [3, 3, 3, 2]
	for (let userIndex = 0; userIndex < legacyWins.length; userIndex += 1) {
		for (let count = 0; count < legacyWins[userIndex]!; count += 1) {
			await addGame(userIndex, "WON", [])
		}
	}

	for (let count = 0; count < 40; count += 1) {
		await addGame(count % 9, "WON", ["baker", "candy", "delta", "apple"])
	}
	for (let count = 0; count < 20; count += 1) {
		await addGame(count % 9, "COMPLETE", ["baker", "candy", "delta", "eagle", "fable", "grape"])
	}
	for (let count = 0; count < 23; count += 1) {
		await addGame(count % 9, "IN_PROGRESS", ["baker", "candy"])
	}
	for (let count = 0; count < 27; count += 1) {
		await addGame(count % 9, "EMPTY", [])
	}
}

describe("production-shaped migrate", () => {
	afterAll(async () => {
		if (!enabled || !createdDatabase) return
		let admin = clientFor("postgres")
		try {
			await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS ${databaseName}`)
		} finally {
			await admin.$disconnect()
		}
	})

	it("applies every new migration on the production shape and leaves legacy rows unchanged", async () => {
		if (!enabled) return

		let admin = clientFor("postgres")
		try {
			await admin.$executeRawUnsafe(`CREATE DATABASE ${databaseName}`)
			createdDatabase = true
		} finally {
			await admin.$disconnect()
		}

		let url = databaseUrl(databaseName)
		for (let name of appliedMigrations) {
			await run(
				"pnpm",
				["exec", "prisma", "db", "execute", "--file", `prisma/migrations/${name}/migration.sql`],
				url,
			)
		}

		let db = clientFor(databaseName)
		try {
			await seedProdShape(db)

			let counts = await db.$queryRaw<
				Array<{ users: number; games: number; guesses: number; legacy_wins: number }>
			>`
				SELECT
					(SELECT COUNT(*)::int FROM "User") AS users,
					(SELECT COUNT(*)::int FROM "Game") AS games,
					(SELECT COUNT(*)::int FROM "Guess") AS guesses,
					(
						SELECT COUNT(*)::int
						FROM "Game" AS game
						WHERE game.status = 'WON'
							AND NOT EXISTS (SELECT 1 FROM "Guess" AS guess WHERE guess."gameId" = game.id)
					) AS legacy_wins
			`
			expect(counts[0]).toEqual({ users: 9, games: 121, guesses: 326, legacy_wins: 11 })

			let before = await snapshot(db)

			for (let name of appliedMigrations) {
				await run("pnpm", ["exec", "prisma", "migrate", "resolve", "--applied", name], url)
			}

			let migrateOutput = await run("pnpm", ["db:migrate"], url)
			expect(migrateOutput.includes("20270102166000_game_status_guess_cap")).toBe(true)

			let finished = await db.$queryRaw<Array<{ migration_name: string }>>`
				SELECT migration_name
				FROM "_prisma_migrations"
				WHERE finished_at IS NOT NULL
				ORDER BY migration_name
			`
			let finishedNames = new Set(finished.map((row) => row.migration_name))
			for (let name of [...appliedMigrations, ...newMigrations]) {
				expect(finishedNames.has(name)).toBe(true)
			}

			expect(await snapshot(db)).toEqual(before)

			let legacy = await db.$queryRaw<Array<{ id: string; status: string; guesses: number }>>`
				SELECT game.id, game.status::text AS status, COUNT(guess.id)::int AS guesses
				FROM "Game" AS game
				LEFT JOIN "Guess" AS guess ON guess."gameId" = game.id
				WHERE game.id = 'clgame000000000000000000'
				GROUP BY game.id, game.status
			`
			expect(legacy[0]).toEqual({
				id: "clgame000000000000000000",
				status: "WON",
				guesses: 0,
			})

			let rejected = ""
			try {
				await db.$executeRaw`
					INSERT INTO "Game" (id, "createdAt", "updatedAt", day, "userId", word, status)
					VALUES (
						'clnewwonwithoutguesses001',
						NOW(),
						NOW(),
						'2026-12-01',
						'cluser000000000000000000',
						'apple',
						'WON'
					)
				`
			} catch (error) {
				rejected = error instanceof Error ? error.message : String(error)
			}
			expect(rejected.includes("WON without a winning guess")).toBe(true)

			await db.$executeRaw`
				UPDATE "Game"
				SET word = 'apple', "updatedAt" = "updatedAt"
				WHERE id = 'clgame000000000000000000'
			`
			let unchanged = await db.$queryRaw<Array<{ status: string; guesses: number }>>`
				SELECT game.status::text AS status, COUNT(guess.id)::int AS guesses
				FROM "Game" AS game
				LEFT JOIN "Guess" AS guess ON guess."gameId" = game.id
				WHERE game.id = 'clgame000000000000000000'
				GROUP BY game.status
			`
			expect(unchanged[0]).toEqual({ status: "WON", guesses: 0 })

			let badGuess = ""
			try {
				await db.$executeRaw`
					INSERT INTO "Guess" (id, "createdAt", "updatedAt", "gameId", guess)
					VALUES ('clnewguesswithoutwin0001', NOW(), NOW(), 'clgame000000000000000000', 'baker')
				`
			} catch (error) {
				badGuess = error instanceof Error ? error.message : String(error)
			}
			expect(badGuess.includes("WON without a winning guess")).toBe(true)

			await db.$transaction([
				db.$executeRaw`
					INSERT INTO "Game" (id, "createdAt", "updatedAt", day, "userId", word, status)
					VALUES (
						'clnewvalidwin00000000001',
						NOW(),
						NOW(),
						'2026-12-02',
						'cluser000000000000000000',
						'apple',
						'EMPTY'
					)
				`,
				db.$executeRaw`
					INSERT INTO "Guess" (id, "createdAt", "updatedAt", "gameId", guess)
					VALUES ('clnewvalidguess000000001', NOW(), NOW(), 'clnewvalidwin00000000001', 'apple')
				`,
				db.$executeRaw`
					UPDATE "Game"
					SET status = 'WON'
					WHERE id = 'clnewvalidwin00000000001'
				`,
			])
			let valid = await db.$queryRaw<Array<{ status: string }>>`
				SELECT status::text AS status FROM "Game" WHERE id = 'clnewvalidwin00000000001'
			`
			expect(valid[0]?.status).toBe("WON")

			await run(
				"pnpm",
				[
					"exec",
					"prisma",
					"db",
					"execute",
					"--file",
					"prisma/migrations/20270102166000_game_status_guess_cap/migration.sql",
				],
				url,
			)
			await run(
				"pnpm",
				[
					"exec",
					"prisma",
					"db",
					"execute",
					"--file",
					"prisma/migrations/20270102161000_user_email_lower_unique/migration.sql",
				],
				url,
			)
		} finally {
			await db.$disconnect()
		}
	})
})
