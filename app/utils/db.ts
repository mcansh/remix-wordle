import { PrismaPg } from "@prisma/adapter-pg"
import Redis from "ioredis"

import { env } from "#app/env.ts"
import { PrismaClient } from "#app/generated/prisma/client.ts"

export const DATABASE_POOL = {
	max: 10,
	connectionTimeoutMillis: 5_000,
	idleTimeoutMillis: 30_000,
	statement_timeout: 10_000,
	idle_in_transaction_session_timeout: 15_000,
} as const

const adapter = new PrismaPg({
	connectionString: env.DATABASE_URL,
	...DATABASE_POOL,
})
export const db = new PrismaClient({ adapter })

export const redis = new Redis(env.REDIS_URL, {
	maxRetriesPerRequest: null,
	enableReadyCheck: false,
})

export async function disconnectDatabase() {
	await db.$disconnect()
	redis.disconnect()
}
