import type { Handle } from "remix/component"

import type { PlayerStats } from "#app/models/stats.ts"

const STATS = [
	{ label: "Played", field: "played" },
	{ label: "Win %", field: "winPercent" },
	{ label: "Current streak", field: "currentStreak" },
	{ label: "Max streak", field: "maxStreak" },
] as const

const BAR_MIN_WIDTH = "1.75rem"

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
				<h3 class="mt-4 text-center text-sm font-semibold text-gray-900">Guess distribution</h3>
				<ol class="mt-2 grid gap-1">
					{stats.distribution.map((count, index) => {
						let guessNumber = index + 1
						let highlighted = stats.highlightGuess === guessNumber
						let guessLabel = guessNumber === 1 ? "1 guess" : `${guessNumber} guesses`
						let share = (count / maxCount) * 100
						return (
							<li
								key={guessNumber}
								class="grid grid-cols-[1.25rem_minmax(0,1fr)] items-center gap-2 text-sm"
								data-guess={guessNumber}
							>
								<span class="text-right font-semibold text-gray-700 tabular-nums">
									{guessNumber}
									{highlighted ? <span class="sr-only"> This game</span> : null}
								</span>
								<div class="min-w-0">
									<div
										role="meter"
										aria-label={guessLabel}
										aria-valuemin={0}
										aria-valuemax={maxCount}
										aria-valuenow={count}
										aria-valuetext={String(count)}
										data-highlight={highlighted ? "true" : "false"}
										class={
											highlighted
												? "flex h-5 items-center justify-end bg-green-700 px-1.5 font-bold text-white tabular-nums"
												: "flex h-5 items-center justify-end bg-gray-600 px-1.5 font-bold text-white tabular-nums"
										}
										style={{ width: `max(${BAR_MIN_WIDTH}, ${share}%)` }}
									>
										<span aria-hidden="true">{count}</span>
									</div>
								</div>
							</li>
						)
					})}
				</ol>
			</section>
		)
	}
}
