import { mock } from "remix/test"

import { Prisma } from "#app/generated/prisma/client.ts"

type UserRecord = {
	id: string
	email: string
	username: string
	password: string
	createdAt: Date
	updatedAt: Date
}

type GameRecord = {
	id: string
	createdAt: Date
	updatedAt: Date
	day: Date
	userId: string
	word: string
	status: string
	guesses: Array<{ guess: string }>
}

const defaultUsers: Array<UserRecord> = [
	{
		id: "user-test",
		email: "testuser@example.com",
		username: "testuser",
		password: "hashed-mytestaccountpassword",
		createdAt: new Date("2026-01-01T00:00:00.000Z"),
		updatedAt: new Date("2026-01-01T00:00:00.000Z"),
	},
	{
		id: "user-customer",
		email: "customer@example.com",
		username: "customer",
		password: "hashed-password123",
		createdAt: new Date("2026-01-01T00:00:00.000Z"),
		updatedAt: new Date("2026-01-01T00:00:00.000Z"),
	},
]

let users: Array<UserRecord> = []
let games: Array<GameRecord> = []
let redisStore = new Map<string, string>()
let redisTtls = new Map<string, number>()

function sameDay(left: unknown, right: unknown) {
	return left instanceof Date && right instanceof Date && left.getTime() === right.getTime()
}

function matchesWhere(record: Record<string, unknown>, where: Record<string, unknown> | undefined) {
	if (!where) return true
	return Object.entries(where).every(([key, expected]) => {
		if (key === "userId_day" && expected && typeof expected === "object") {
			let unique = expected as { userId?: string; day?: Date }
			return record.userId === unique.userId && sameDay(record.day, unique.day)
		}
		return record[key] === expected
	})
}

function applyOmit<T extends Record<string, unknown>>(
	record: T,
	omit: Record<string, boolean> | undefined,
): T {
	if (!omit) return { ...record }
	let copy = { ...record }
	for (let [key, drop] of Object.entries(omit)) {
		if (drop) delete copy[key]
	}
	return copy
}

function nestedCreates(value: unknown): Array<{ guess?: string }> {
	if (value == null || typeof value !== "object" || !("create" in value)) {
		return []
	}
	let created = (value as { create?: { guess?: string } | Array<{ guess?: string }> }).create
	if (created == null) return []
	return Array.isArray(created) ? created : [created]
}

function createMock<T extends (...args: Array<never>) => unknown>(impl: T) {
	return mock.fn(impl)
}

export const userDb = {
	findFirst: createMock(
		async (args: { where?: Record<string, unknown>; omit?: Record<string, boolean> } = {}) => {
			let user = users.find((row) => matchesWhere(row, args.where))
			return user ? applyOmit(user, args.omit) : null
		},
	),
	findUnique: createMock(
		async (args: { where?: Record<string, unknown>; omit?: Record<string, boolean> } = {}) => {
			let user = users.find((row) => matchesWhere(row, args.where))
			return user ? applyOmit(user, args.omit) : null
		},
	),
	create: createMock(async (args: { data: Omit<UserRecord, "id" | "createdAt" | "updatedAt"> }) => {
		let email = args.data.email.trim().toLowerCase()
		let username = args.data.username.trim()
		let duplicate = users.some(
			(row) =>
				row.email.trim().toLowerCase() === email ||
				row.username.trim().toLowerCase() === username.toLowerCase(),
		)
		if (duplicate) {
			throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
				code: "P2002",
				clientVersion: "test",
			})
		}
		let user: UserRecord = {
			id: `user-${users.length + 1}`,
			createdAt: new Date(),
			updatedAt: new Date(),
			...args.data,
			email,
			username,
		}
		users.push(user)
		return user
	}),
	count: createMock(async () => users.length),
	update: createMock(async (args: { where: { id: string }; data: Record<string, unknown> }) => {
		let user = users.find((row) => row.id === args.where.id)
		if (!user) return null
		Object.assign(user, args.data, { updatedAt: new Date() })
		return user
	}),
}

export const gameDb = {
	findFirst: createMock(
		async (args: { where?: Record<string, unknown> } = {}) =>
			games.find((row) => matchesWhere(row, args.where)) ?? null,
	),
	findUnique: createMock(
		async (args: { where?: Record<string, unknown> } = {}) =>
			games.find((row) => matchesWhere(row, args.where)) ?? null,
	),
	findMany: createMock(
		async (
			args: {
				where?: Record<string, unknown>
				orderBy?: Record<string, "asc" | "desc"> | Array<Record<string, "asc" | "desc">>
				skip?: number
				take?: number
			} = {},
		) => {
			let rows = games.filter((row) => matchesWhere(row, args.where))
			let order =
				args.orderBy == null ? [] : Array.isArray(args.orderBy) ? args.orderBy : [args.orderBy]
			rows = [...rows].sort((left, right) => {
				for (let clause of order) {
					for (let [key, direction] of Object.entries(clause)) {
						let leftValue = left[key as keyof GameRecord]
						let rightValue = right[key as keyof GameRecord]
						let comparison = 0
						if (leftValue instanceof Date && rightValue instanceof Date) {
							comparison = leftValue.getTime() - rightValue.getTime()
						} else if (String(leftValue) < String(rightValue)) {
							comparison = -1
						} else if (String(leftValue) > String(rightValue)) {
							comparison = 1
						}
						if (comparison !== 0) return direction === "desc" ? -comparison : comparison
					}
				}
				return 0
			})
			let start = args.skip ?? 0
			let end = args.take == null ? undefined : start + args.take
			return rows.slice(start, end).map((row) => ({
				...row,
				_count: { guesses: row.guesses.length },
			}))
		},
	),
	create: createMock(
		async (args: {
			data: {
				userId: string
				word: string
				status: string
				createdAt?: Date
				day?: Date
				guesses?: Array<{ guess: string }>
			}
		}) => {
			let createdAt = args.data.createdAt ?? new Date()
			let day =
				args.data.day instanceof Date
					? args.data.day
					: new Date(
							Date.UTC(createdAt.getUTCFullYear(), createdAt.getUTCMonth(), createdAt.getUTCDate()),
						)
			let duplicate = games.some((row) => row.userId === args.data.userId && sameDay(row.day, day))
			if (duplicate) {
				throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
					code: "P2002",
					clientVersion: "test",
				})
			}
			let game: GameRecord = {
				id: `game-${games.length + 1}`,
				createdAt,
				updatedAt: createdAt,
				day,
				userId: args.data.userId,
				word: args.data.word,
				status: args.data.status,
				guesses: args.data.guesses ?? [],
			}
			games.push(game)
			return game
		},
	),
	update: createMock(async (args: { where: { id: string }; data: Record<string, unknown> }) => {
		let game = games.find((row) => row.id === args.where.id)
		if (!game) return game

		let { guesses, ...scalars } = args.data
		Object.assign(game, scalars)
		if (guesses && typeof guesses === "object" && "deleteMany" in guesses) {
			game.guesses = []
		}
		let created = nestedCreates(guesses)
		for (let row of created) {
			if (typeof row.guess === "string") {
				game.guesses.push({ guess: row.guess })
			}
		}
		return game
	}),
	count: createMock(
		async (args: { where?: Record<string, unknown> } = {}) =>
			games.filter((row) => matchesWhere(row, args.where)).length,
	),
	findFirstOrThrow: createMock(async (args: { where?: Record<string, unknown> } = {}) => {
		let game = games.find((row) => matchesWhere(row, args.where))
		if (!game) throw new Error("No Game found")
		return game
	}),
	findUniqueOrThrow: createMock(async (args: { where?: Record<string, unknown> } = {}) => {
		let game = games.find((row) => matchesWhere(row, args.where))
		if (!game) throw new Error("No Game found")
		return game
	}),
}

export const redis = {
	get: createMock(async (key: string) => redisStore.get(key) ?? null),
	set: createMock(async (key: string, value: string, ...args: Array<string | number>) => {
		if (args.includes("NX") && redisStore.has(key)) {
			return null
		}
		redisStore.set(key, String(value))
		if (args[0] === "EX" && typeof args[1] === "number") {
			redisTtls.set(key, args[1])
		} else if (args[0] === "EX" && typeof args[1] === "string") {
			redisTtls.set(key, Number(args[1]))
		} else if (args[0] === "PX" && (typeof args[1] === "number" || typeof args[1] === "string")) {
			redisTtls.set(key, Math.max(1, Math.ceil(Number(args[1]) / 1000)))
		}
		return "OK"
	}),
	del: createMock(async (key: string) => {
		redisStore.delete(key)
		redisTtls.delete(key)
		return 1
	}),
	getdel: createMock(async (key: string) => {
		let value = redisStore.get(key) ?? null
		redisStore.delete(key)
		redisTtls.delete(key)
		return value
	}),
	ttl: createMock(async (key: string) => redisTtls.get(key) ?? -1),
	pttl: createMock(async (key: string) => {
		if (!redisStore.has(key)) return -2
		let ttl = redisTtls.get(key)
		return ttl == null ? -1 : ttl * 1000
	}),
	quit: createMock(async () => "OK"),
	eval: createMock(
		async (
			script: string,
			_keyCount: number,
			pointerKey: string,
			tokenHash: string,
			ttl: string | number,
		) => {
			if (script.includes('redis.call("del", KEYS[1])')) {
				if (redisStore.get(pointerKey) === String(tokenHash)) {
					redisStore.delete(pointerKey)
					redisTtls.delete(pointerKey)
					return 1
				}
				return 0
			}
			if (!redisStore.has(`password-reset:${tokenHash}`)) {
				return redisStore.get(pointerKey) ?? null
			}
			let previous = redisStore.get(pointerKey) ?? null
			redisStore.set(pointerKey, String(tokenHash))
			redisTtls.set(pointerKey, Number(ttl))
			if (previous && previous !== tokenHash) {
				redisStore.delete(`password-reset:${previous}`)
				redisTtls.delete(`password-reset:${previous}`)
			}
			return previous
		},
	),
	disconnect() {
		return undefined
	},
}

export function getRedisKeys() {
	return [...redisStore.keys()]
}

export function getRedisValue(key: string) {
	return redisStore.get(key) ?? null
}

export function getRedisTtl(key: string) {
	return redisTtls.get(key) ?? -1
}

let transactionTail = Promise.resolve()

export const db = {
	user: userDb,
	game: gameDb,
	guess: {
		create: createMock(async () => ({})),
	},
	$queryRaw: createMock(async (...args: Array<unknown>) => {
		let strings = args[0]
		let sql = Array.isArray(strings) ? strings.join(" ") : String(strings ?? "")
		let values = args.slice(1)
		if (sql.includes("lower(username)")) {
			let folded = String(values[0] ?? "").toLowerCase()
			let user = users.find((row) => row.username.trim().toLowerCase() === folded)
			return user ? [user] : []
		}
		if (sql.includes("win_groups")) {
			// handled below
		} else if (sql.includes("SELECT 1")) {
			return [{ "?column?": 1 }]
		} else {
			return []
		}

		let userId = String(values[0] ?? "")
		let today = String(values[1] ?? "")
		let finished = games
			.filter(
				(game) => game.userId === userId && (game.status === "WON" || game.status === "COMPLETE"),
			)
			.map((game) => ({
				dayKey: game.day.toISOString().slice(0, 10),
				won: game.status === "WON",
				guessCount: game.guesses.length,
			}))
		let { computePlayerStats, latestWinningGuess } = await import("#app/models/stats.ts")
		let stats = computePlayerStats(finished, today, latestWinningGuess(finished))
		let wins = finished.filter((game) => game.won).length
		return [
			{
				played: stats.played,
				wins,
				d1: stats.distribution[0] ?? 0,
				d2: stats.distribution[1] ?? 0,
				d3: stats.distribution[2] ?? 0,
				d4: stats.distribution[3] ?? 0,
				d5: stats.distribution[4] ?? 0,
				d6: stats.distribution[5] ?? 0,
				current_streak: stats.currentStreak,
				max_streak: stats.maxStreak,
				highlight_guess: stats.highlightGuess,
			},
		]
	}),
	$disconnect: async () => undefined,
	$transaction: async <T>(fn: (tx: unknown) => Promise<T>) => {
		let previous = transactionTail
		let release = () => {}
		transactionTail = new Promise<void>((resolve) => {
			release = resolve
		})
		await previous
		try {
			return await fn(db)
		} finally {
			release()
		}
	},
}

const mocks = [
	userDb.findFirst,
	userDb.findUnique,
	userDb.create,
	userDb.count,
	userDb.update,
	gameDb.findFirst,
	gameDb.findUnique,
	gameDb.findMany,
	gameDb.create,
	gameDb.update,
	gameDb.count,
	gameDb.findFirstOrThrow,
	gameDb.findUniqueOrThrow,
	db.$queryRaw,
	redis.get,
	redis.set,
	redis.del,
	redis.getdel,
	redis.ttl,
	redis.quit,
	redis.eval,
	db.guess.create,
]

export async function disconnectDatabase() {
	await db.$disconnect()
	redis.disconnect()
}

export function resetDbMocks() {
	users = defaultUsers.map((user) => ({ ...user }))
	games = []
	redisStore = new Map()
	redisTtls = new Map()
	for (let mocked of mocks) {
		mocked.mock.resetCalls()
		mocked.mock.restore()
	}
}

resetDbMocks()
