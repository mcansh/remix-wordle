import type { Action } from "remix/router"

import type { routes } from "#app/routes.ts"
import { db } from "#app/utils/db.ts"

export const health = {
	middleware: [],
	async handler() {
		try {
			await db.user.count()
			return new Response("OK")
		} catch (error: unknown) {
			console.log("healthcheck ❌", { error })
			return new Response("ERROR", { status: 500 })
		}
	},
} satisfies Action<typeof routes.health>
