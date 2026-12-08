import clsx from "clsx"
import type { Handle } from "remix/component"

import type { GuessDistribution, PlayerStats } from "#app/models/stats.ts"
import { mostCommonGuesses } from "#app/models/stats.ts"

const HEAT = [
	"border-2 border-dashed border-gray-500 bg-white font-semibold text-gray-600",
	"border-[1.5px] border-green-700 bg-green-200 text-green-900",
	"border-[1.5px] border-green-700 bg-green-300 text-green-900",
	"bg-green-800 text-white",
]

const SWATCH = [
	"border-[1.5px] border-dashed border-gray-500 bg-white",
	"border-[1.5px] border-green-700 bg-green-200",
	"border-[1.5px] border-green-700 bg-green-300",
	"bg-green-800",
]

function heatLevel(count: number, distribution: GuessDistribution) {
	if (count === 0) return 0
	let positive = distribution.filter((value) => value > 0)
	let min = Math.min(...positive)
	let max = Math.max(...positive)
	if (count === max) return 3
	if (count === min) return 1
	return 2
}

function emphasis(value: number | string) {
	return <b class="font-bold text-green-700 tabular-nums">{value}</b>
}

function guessMarks(guesses: Array<number>) {
	let marks = []
	for (let index = 0; index < guesses.length; index += 1) {
		let guess = guesses[index]
		if (guess == null) continue
		if (index > 0) marks.push(index === guesses.length - 1 ? " and " : ", ")
		marks.push(
			<b key={guess} class="font-bold text-green-700 tabular-nums">
				{guess}
			</b>,
		)
	}
	return marks
}

function Lead(stats: PlayerStats) {
	if (stats.played === 0) return "You have not played a game yet."

	let guesses = mostCommonGuesses(stats.distribution)
	let percent = emphasis(`${stats.winPercent}%`)
	if (guesses.length === 0) return <>You win {percent} of your games.</>
	let noun = guesses.length === 1 ? "guess" : "guesses"
	return (
		<>
			You win {percent} of your games, most often on {noun} {guessMarks(guesses)} among the wins
			shown below.
		</>
	)
}

function dayUnit(count: number) {
	return count === 1 ? "day" : "days"
}

function StreakPips(current: number, max: number) {
	if (max <= 0) return null
	let total = Math.min(max, 10)
	let filled = current <= 0 ? 0 : Math.round((current / max) * total)
	if (current > 0 && filled < 1) filled = 1
	if (current >= max) filled = total
	let pips = []
	for (let index = 0; index < total; index += 1) {
		pips.push(
			<span
				key={index}
				class={
					index < filled
						? "block h-4 w-2 rounded-[2px] border border-green-700 bg-green-700"
						: "block h-4 w-2 rounded-[2px] border border-gray-500 bg-gray-100"
				}
			/>,
		)
	}
	return (
		<span class="inline-flex gap-[3px]" aria-hidden="true">
			{pips}
		</span>
	)
}

function tileLabel(guess: number, count: number, highlightLabel: string | null) {
	let guessNoun = guess === 1 ? "guess" : "guesses"
	let winNoun = count === 1 ? "win" : "wins"
	let label = `${guess} ${guessNoun}, ${count} ${winNoun}`
	if (highlightLabel != null) label += `. ${highlightLabel}`
	return label
}

export function StatsPanel(handle: Handle<{ stats: PlayerStats; highlightLabel?: string }>) {
	return () => {
		let { stats, highlightLabel = "Latest win" } = handle.props
		return (
			<section
				aria-label="Statistics"
				class="text-left text-base text-gray-900 selection:bg-green-200 selection:text-gray-900"
			>
				<h2 class="mt-1 text-lg leading-7 font-semibold">Statistics</h2>
				<p class="mt-2 text-[1.375rem] leading-7 font-semibold text-balance">{Lead(stats)}</p>
				<div class="mt-6">
					<h3 class="flex items-baseline justify-between text-base leading-6 font-semibold">
						Guess distribution
						<span class="text-xs leading-4 font-normal text-gray-600">wins per guess</span>
					</h3>
					<ol
						role="list"
						aria-label="Wins by number of guesses"
						class="mt-3 grid list-none grid-cols-6 gap-2 p-0"
					>
						{stats.distribution.map((count, index) => {
							let guess = index + 1
							let level = heatLevel(count, stats.distribution)
							let highlighted = stats.highlightGuess === guess
							return (
								<li
									key={guess}
									data-guess={guess}
									data-heat={level}
									data-highlight={highlighted ? "true" : "false"}
									class={clsx(
										"flex aspect-square items-center justify-center rounded-md text-2xl leading-none tabular-nums",
										HEAT[level],
										highlighted ? "ring-2 ring-gray-900 ring-offset-2" : null,
									)}
								>
									<span aria-hidden="true">{count}</span>
									<span class="sr-only">
										{tileLabel(guess, count, highlighted ? highlightLabel : null)}
									</span>
								</li>
							)
						})}
					</ol>
					<ol
						aria-hidden="true"
						class="mt-2 grid list-none grid-cols-6 gap-2 p-0 text-center text-sm leading-5 font-semibold text-gray-700 tabular-nums"
					>
						{stats.distribution.map((_count, index) => {
							let guess = index + 1
							let highlighted = stats.highlightGuess === guess
							return (
								<li key={guess} class={highlighted ? "text-gray-900" : undefined}>
									{guess}
								</li>
							)
						})}
					</ol>
					<div class="mt-3.5 flex items-center justify-between text-xs leading-4 text-gray-600">
						<span class="flex items-center gap-1" aria-hidden="true">
							Fewer
							{SWATCH.map((swatch) => (
								<span key={swatch} class={clsx("inline-block size-4 rounded-[3px]", swatch)} />
							))}
							More
						</span>
						<span class="inline-flex items-center gap-1.5">
							<span class="inline-block size-3.5 rounded-[3px] bg-white ring-[1.5px] ring-gray-900" />
							{highlightLabel}
						</span>
					</div>
				</div>
				<dl class="mt-7 border-t border-gray-300">
					<div class="flex min-h-12 items-center justify-between gap-4 border-b border-gray-200">
						<dt class="text-[0.9375rem] leading-6 text-gray-700">Played</dt>
						<dd class="m-0 text-xl leading-7 font-semibold tabular-nums">{stats.played}</dd>
					</div>
					<div class="flex min-h-12 items-center justify-between gap-4 border-b border-gray-200">
						<dt class="text-[0.9375rem] leading-6 text-gray-700">Win rate</dt>
						<dd class="m-0 text-xl leading-7 font-semibold tabular-nums">{stats.winPercent}%</dd>
					</div>
					<div class="flex min-h-12 items-center justify-between gap-4 border-b border-gray-200">
						<dt class="text-[0.9375rem] leading-6 text-gray-700">Current streak</dt>
						<dd class="m-0 flex items-center gap-2.5 text-xl leading-7 font-semibold tabular-nums">
							{StreakPips(stats.currentStreak, stats.maxStreak)}
							{stats.currentStreak}{" "}
							<small class="text-[0.8125rem] font-normal text-gray-600">
								{dayUnit(stats.currentStreak)}
							</small>
						</dd>
					</div>
					<div class="flex min-h-12 items-center justify-between gap-4 border-b border-gray-200">
						<dt class="text-[0.9375rem] leading-6 text-gray-700">Max streak</dt>
						<dd class="m-0 text-xl leading-7 font-semibold tabular-nums">
							{stats.maxStreak}{" "}
							<small class="text-[0.8125rem] font-normal text-gray-600">
								{dayUnit(stats.maxStreak)}
							</small>
						</dd>
					</div>
				</dl>
			</section>
		)
	}
}
