import type { Handle } from "remix/component"
import { redirect } from "remix/response/redirect"
import type { Action } from "remix/router"

import { Document } from "#app/components/document.tsx"
import { StatsPanel } from "#app/components/stats-panel.tsx"
import { getReturnToQuery, requireAuth } from "#app/middleware/auth.ts"
import { loadPlayerStats } from "#app/models/stats.ts"
import type { PlayerStats } from "#app/models/stats.ts"
import { routes } from "#app/routes.ts"
import { render } from "#app/utils/render.ts"

function StatsPage(handle: Handle<{ url: URL; stats: PlayerStats }>) {
	return () => {
		let { stats } = handle.props
		return (
			<Document url={handle.props.url} head={<title>Remix Wordle Stats</title>}>
				<div class="mx-auto h-full max-w-sm px-4">
					<header class="flex items-center justify-between">
						<h1 class="py-4 text-4xl font-semibold">Remix Wordle</h1>
						<a class="text-sm font-medium text-indigo-600" href={routes.home.index.href()}>
							Play
						</a>
					</header>
					<main>
						<StatsPanel stats={stats} />
						<p class="mt-6 text-center text-sm">
							<a class="text-indigo-600" href={routes.history.index.href()}>
								Game history
							</a>
						</p>
					</main>
				</div>
			</Document>
		)
	}
}

export const stats = {
	middleware: [requireAuth],
	async handler(context) {
		let auth = context.auth
		if (auth.ok === false) {
			return redirect(
				routes.auth.login.index.href(undefined, { searchParams: getReturnToQuery(context.url) }),
			)
		}

		let summary = await loadPlayerStats(auth.identity.user.id, new Date(), null)
		return render(<StatsPage url={context.url} stats={summary} />)
	},
} satisfies Action<typeof routes.stats>
