import { router } from "./router.ts"
import { disconnectDatabase } from "./utils/db.ts"

export async function closeDatabase() {
	await disconnectDatabase()
}

export default {
	async fetch(request: Request) {
		return await router.fetch(request)
	},
}

if (import.meta.hot) {
	import.meta.hot.accept()
}
