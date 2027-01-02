import clsx from "clsx"
import type { Handle } from "remix/component"
import { clientEntry, on } from "remix/component"

import { StatsPanel } from "#app/components/stats-panel.tsx"
import checkIconUrl from "#app/icons/check.svg"
import xIconUrl from "#app/icons/x.svg"
import type { PlayerStats } from "#app/models/stats.ts"
import { routes } from "#app/routes.ts"
import { boardToEmoji } from "#app/utils/board-to-emoji.ts"
import type { ComputedGuess } from "#app/utils/game.ts"

type GameOverModalProps = {
	currentGuess: number
	guesses: Array<{
		letters: Array<Pick<ComputedGuess, "id" | "state" | "letter">>
	}>
	totalGuesses: number
	winner: boolean
	word: string
	stats: PlayerStats
}

export function shareGuessLabel(winner: boolean, currentGuess: number, totalGuesses: number) {
	if (winner && currentGuess === 0) return "Won"
	return (winner ? currentGuess : "X") + "/" + totalGuesses
}

export function GameOverModal(handle: Handle<GameOverModalProps>) {
	return () => {
		let { guesses, winner, word, stats } = handle.props
		return (
			<div class="relative z-10" role="dialog" aria-modal="true">
				<div class="fixed inset-0 bg-gray-500/75 transition-opacity" />
				<div class="fixed inset-0 z-10 overflow-y-auto">
					<div class="flex min-h-full items-end justify-center p-4 text-center sm:items-center sm:p-0">
						<div class="relative transform overflow-hidden rounded-lg bg-white px-4 pt-5 pb-4 text-left shadow-xl transition-all sm:my-8 sm:w-full sm:max-w-sm sm:p-6">
							<div>
								<div
									class={clsx(
										"mx-auto flex h-12 w-12 items-center justify-center rounded-full",
										winner ? "bg-green-100" : "bg-red-100",
									)}
								>
									<svg
										aria-hidden="true"
										class={clsx("h-6 w-6", winner ? "text-green-600" : "text-red-600")}
									>
										<use href={winner ? checkIconUrl : xIconUrl} />
									</svg>
								</div>
								<div class="mt-3 text-center sm:mt-5">
									<h3 class="text-lg leading-6 font-medium text-gray-900">Game Summary</h3>
									<div class="mt-2">
										<div class="whitespace-pre">{boardToEmoji(guesses)}</div>
										<CopyButton {...handle.props} />
										<div class="mt-2 space-y-2 text-sm text-gray-500">
											{winner && handle.props.currentGuess === 0 ? (
												<p>Guesses for this win were not recorded.</p>
											) : null}
											<p>
												The word was <strong>{word}</strong>. Come back and try again tomorrow
											</p>

											<StatsPanel stats={stats} highlightLabel="This game" />

											<p>
												View your&nbsp;
												<a class="text-indigo-600" href={routes.history.index.href()}>
													full game history
												</a>
											</p>
										</div>
									</div>
								</div>
							</div>
						</div>
					</div>
				</div>
			</div>
		)
	}
}

export const CopyButton = clientEntry(
	import.meta.url,
	function CopyButton(handle: Handle<Omit<GameOverModalProps, "stats" | "word">>) {
		let copied = false
		let ready = false

		let { currentGuess, guesses, totalGuesses, winner } = handle.props

		handle.queueTask(() => {
			ready = true
			handle.update()
		})

		return () => (
			<button
				type="button"
				disabled={!ready}
				class="mx-auto my-4 flex justify-center rounded-md border border-transparent bg-indigo-600 px-4 py-2 text-base font-medium text-white shadow-sm hover:bg-indigo-700 focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:outline-none sm:text-sm"
				mix={[
					on("click", async () => {
						let guessString = shareGuessLabel(winner, currentGuess, totalGuesses)

						let text =
							`Remix Wordle - ${guessString} \n` +
							boardToEmoji(guesses)
								.split("\n")
								.map((line) => line.trim())
								.join("\n")
						try {
							let type = "text/plain"
							let blob = new Blob([text], { type })
							let write = [new ClipboardItem({ [type]: blob })]
							await window.navigator.clipboard.write(write)
							copied = true
							await handle.update()

							setTimeout(async () => {
								copied = false
								await handle.update()
							}, 2_000)
						} catch {
							// browser doesn't support clipboard api
						}
					}),
				]}
			>
				{copied ? "Copied to clipboard 📋" : "Copy to clipboard 📋"}
			</button>
		)
	},
)
