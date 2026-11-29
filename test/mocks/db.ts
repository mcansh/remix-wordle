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
		let actual = record[key]
		if (expected && typeof expected === "object") {
			let range = expected as { gte?: Date; lte?: Date; lt?: Date; gt?: Date }
			if (!(actual instanceof Date)) return false
			if (range.gte instanceof Date && actual < range.gte) return false
			if (range.lte instanceof Date && actual > range.lte) return false
			if (range.lt instanceof Date && actual >= range.lt) return false
			if (range.gt instanceof Date && actual <= range.gt) return false
			if (
				range.gte instanceof Date ||
				range.lte instanceof Date ||
				range.lt instanceof Date ||
				range.gt instanceof Date
			) {
				return true
			}
		}
		return actual === expected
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
		let user: UserRecord = {
			id: `user-${users.length + 1}`,
			createdAt: new Date(),
			updatedAt: new Date(),
			...args.data,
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
	findMany: createMock(async (args: { where?: Record<string, unknown> } = {}) =>
		games.filter((row) => matchesWhere(row, args.where)),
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
	eval: createMock(
		async (
			_script: string,
			_keyCount: number,
			pointerKey: string,
			tokenHash: string,
			ttl: string | number,
		) => {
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
	setEx: createMock(async (key: string, ttl: number, value: string) => {
		redisStore.set(key, String(value))
		redisTtls.set(key, ttl)
		return "OK"
	}),
	expire: createMock(async () => 1),
	ttl: createMock(async (key: string) => redisTtls.get(key) ?? -1),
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
	$queryRaw: createMock(async () => []),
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
	redis.eval,
	redis.setEx,
	redis.expire,
	redis.ttl,
	db.guess.create,
]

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
