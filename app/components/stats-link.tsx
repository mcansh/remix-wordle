import type { Handle } from "remix/component"

import { routes } from "#app/routes.ts"

export function StatsLink(_handle: Handle) {
	return () => (
		<a class="text-sm font-medium text-indigo-600" href={routes.stats.href()}>
			Stats
		</a>
	)
}
