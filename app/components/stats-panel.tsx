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
				<dl class="mt-3 grid grid-cols-4 items-start gap-1 text-center">
					{STATS.map((item) => (
						<div key={item.label} class="min-w-0">
							<dd class="text-3xl font-semibold text-gray-900 tabular-nums">{stats[item.field]}</dd>
							<dt class="mt-1 text-xs leading-tight text-gray-500">
								<span class="sr-only">{item.label}</span>
								{(item.label.length > 8 ? item.label.split(" ") : [item.label]).map((word) => (
									<span key={word} aria-hidden="true" class="block">
										{word}
									</span>
								))}
							</dt>
						</div>
					))}
				</dl>
				<h3 class="mt-6 text-center text-sm font-semibold text-gray-900">Guess distribution</h3>
				<ol class="mt-3 grid gap-1.5">
					{stats.distribution.map((count, index) => {
						let guessNumber = index + 1
						let highlighted = stats.highlightGuess === guessNumber
						let guessLabel = guessNumber === 1 ? "1 guess" : `${guessNumber} guesses`
						let share = (count / maxCount) * 100
						return (
							<li
								key={guessNumber}
								class="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-2 text-sm"
								data-guess={guessNumber}
							>
								<span class="text-right font-semibold text-gray-700 tabular-nums">
									{guessNumber}
									{highlighted ? <span class="sr-only"> This game</span> : null}
								</span>
								<div
									role="meter"
									aria-label={guessLabel}
									aria-valuemin={0}
									aria-valuemax={maxCount}
									aria-valuenow={count}
									aria-valuetext={String(count)}
									data-highlight={highlighted ? "true" : "false"}
									class="h-6 overflow-hidden rounded-full bg-gray-50"
								>
									<div
										class={
											highlighted
												? "h-full rounded-full bg-green-600"
												: "h-full rounded-full bg-gray-500"
										}
										style={{ width: count === 0 ? "0" : `max(1.5rem, ${share}%)` }}
									/>
								</div>
								<span
									aria-hidden="true"
									class="min-w-6 text-right font-semibold text-gray-900 tabular-nums"
								>
									{count}
								</span>
							</li>
						)
					})}
				</ol>
			</section>
		)
	}
}
