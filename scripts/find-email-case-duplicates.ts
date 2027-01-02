import { PrismaPg } from "@prisma/adapter-pg"

import { PrismaClient } from "#app/generated/prisma/client.ts"

const databaseUrl = process.env.DATABASE_URL
if (databaseUrl == null || databaseUrl === "") {
	console.error("DATABASE_URL is required")
	process.exit(1)
}

const adapter = new PrismaPg({ connectionString: databaseUrl })
const db = new PrismaClient({ adapter })

type DuplicateGroup = {
	folded: string
	account_count: number
	ids: string
	values: string
}

type BlankUsername = {
	id: string
	username: string
}

async function main() {
	let emailDuplicates = await db.$queryRaw<Array<DuplicateGroup>>`
		SELECT
			lower(btrim(email)) AS folded,
			COUNT(*)::int AS account_count,
			string_agg(id, ', ' ORDER BY id) AS ids,
			string_agg(email, ', ' ORDER BY id) AS values
		FROM "User"
		GROUP BY lower(btrim(email))
		HAVING COUNT(*) > 1
		ORDER BY folded
	`

	let usernameDuplicates = await db.$queryRaw<Array<DuplicateGroup>>`
		SELECT
			lower(btrim(username, E' \t\n\r\f\x0B')) AS folded,
			COUNT(*)::int AS account_count,
			string_agg(id, ', ' ORDER BY id) AS ids,
			string_agg(username, ', ' ORDER BY id) AS values
		FROM "User"
		GROUP BY lower(btrim(username, E' \t\n\r\f\x0B'))
		HAVING COUNT(*) > 1
		ORDER BY folded
	`

	let blankUsernames = await db.$queryRaw<Array<BlankUsername>>`
		SELECT id, username
		FROM "User"
		WHERE btrim(username, E' \t\n\r\f\x0B') = ''
		ORDER BY id
	`

	console.log("email case-duplicate groups:", emailDuplicates.length)
	for (let group of emailDuplicates) {
		console.log(`${group.folded}\t${group.account_count}\t${group.ids}\t${group.values}`)
	}

	console.log("username case-duplicate groups:", usernameDuplicates.length)
	for (let group of usernameDuplicates) {
		console.log(`${group.folded}\t${group.account_count}\t${group.ids}\t${group.values}`)
	}

	console.log("blank usernames:", blankUsernames.length)
	for (let row of blankUsernames) {
		console.log(`${row.id}\t${JSON.stringify(row.username)}`)
	}

	if (emailDuplicates.length > 0 || usernameDuplicates.length > 0 || blankUsernames.length > 0) {
		process.exitCode = 2
	}
}

try {
	await main()
} finally {
	await db.$disconnect()
}
