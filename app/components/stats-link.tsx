import { routes } from "#app/routes.ts"

export function StatsLink() {
	return () => (
		<a class="text-sm font-medium text-indigo-600" href={routes.stats.href()}>
			Stats
		</a>
	)
}
