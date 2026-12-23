import type { Handle } from "remix/component"

import { routes } from "#app/routes.ts"

import { LogoutForm } from "./logout-form.tsx"
import { StatsLink } from "./stats-link.tsx"

export function GameTitle(handle: Handle<{ href: "play" | "stats" }>) {
	return () => (
		<div class="flex items-center justify-between gap-2">
			<h1 class="min-w-0 truncate py-4 text-3xl font-semibold sm:text-4xl">Remix Wordle</h1>
			<div class="flex shrink-0 items-center gap-3">
				{handle.props.href === "play" ? (
					<a class="text-sm font-medium text-indigo-600" href={routes.home.index.href()}>
						Play
					</a>
				) : (
					<StatsLink />
				)}
				<LogoutForm />
			</div>
		</div>
	)
}
