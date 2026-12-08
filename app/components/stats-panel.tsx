import type { Handle } from "remix/component"

import type { PlayerStats } from "#app/models/stats.ts"

const STATS = [
	{ label: "Played", field: "played" },
	{ label: "Win %", field: "winPercent" },
	{ label: "Current streak", field: "currentStreak" },
	{ label: "Max streak", field: "maxStreak" },
] as const

export function StatsPanel(handle: Handle<{ stats: PlayerStats }>) {
	return () => {
		let { stats } = handle.props
		let maxCount = Math.max(1, ...stats.distribution)
		return (
			<section aria-label="Statistics" class="mt-4">
				<h2 class="text-center text-sm font-semibold tracking-wide text-gray-900 uppercase">
					Statistics
				</h2>
				<dl class="mt-3 grid grid-cols-4 gap-2 text-center">
					{STATS.map((item) => (
						<div key={item.label}>
							<dd class="text-2xl font-semibold text-gray-900">{stats[item.field]}</dd>
							<dt class="text-xs text-gray-500">{item.label}</dt>
						</div>
					))}
				</dl>
				<h3 class="mt-4 text-center text-sm font-semibold text-gray-900">Guess distribution</h3>
				<ol class="mt-2 space-y-1">
					{stats.distribution.map((count, index) => {
						let guessNumber = index + 1
						let highlighted = stats.highlightGuess === guessNumber
						let guessLabel = guessNumber === 1 ? "1 guess" : `${guessNumber} guesses`
						return (
							<li
								key={guessNumber}
								class="flex items-center gap-2 text-sm"
								data-guess={guessNumber}
							>
								<span class="w-4 text-gray-700">{guessNumber}</span>
								<meter
									min={0}
									max={maxCount}
									value={count}
									aria-label={guessLabel}
									class={highlighted ? "h-4 flex-1 accent-green-600" : "h-4 flex-1 accent-gray-500"}
									data-highlight={highlighted ? "true" : "false"}
								/>
								<span class={highlighted ? "font-semibold text-green-700" : "text-gray-700"}>
									{count}
								</span>
								{highlighted ? <span class="sr-only">This game</span> : null}
							</li>
						)
					})}
				</ol>
			</section>
		)
	}
}
