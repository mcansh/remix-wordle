import type { Handle } from "remix/component"

import { routes } from "#app/routes.ts"

import { StatsLink } from "./stats-link.tsx"

export function GameTitle(handle: Handle<{ href: "play" | "stats" }>) {
	return () => (
		<div class="flex items-center justify-between gap-3">
			<h1 class="py-4 text-3xl font-semibold whitespace-nowrap sm:text-4xl">Remix Wordle</h1>
			<div class="shrink-0">
				{handle.props.href === "play" ? (
					<a class="text-sm font-medium text-indigo-600" href={routes.home.index.href()}>
						Play
					</a>
				) : (
					<StatsLink />
				)}
			</div>
		</div>
	)
}
