import { clsx } from "clsx"
import type { Handle } from "remix/component"

import { Document } from "#app/components/document.tsx"
import { GameOverModal } from "#app/components/game-over-modal.tsx"
import { Keyboard } from "#app/components/keyboard.tsx"
import { StatsLink } from "#app/components/stats-link.tsx"
import { TOTAL_GUESSES } from "#app/constants.ts"
import type { GameBoard } from "#app/models/game.ts"
import type { PlayerStats } from "#app/models/stats.ts"
import { LetterState } from "#app/utils/game.ts"

export function HistoricalGame(
	handle: Handle<{ url: URL; game: GameBoard; showModal: boolean; stats: PlayerStats | null }>,
) {
	return () => {
		let { game, showModal, stats } = handle.props
		return (
			<Document url={handle.props.url} head={<title>Remix Wordle - Game {game.id}</title>}>
				{showModal && stats != null ? (
					<GameOverModal
						currentGuess={game.currentGuess}
						guesses={game.guesses}
						totalGuesses={TOTAL_GUESSES}
						winner={game.status === "WON"}
						word={"word" in game ? game.word : ""}
						stats={stats}
					/>
				) : null}

				<div class="mx-auto h-full max-w-sm">
					<header class="relative">
						<h1 class="py-4 text-center text-4xl font-semibold">Remix Wordle</h1>
						<div class="absolute top-5 right-0">
							<StatsLink />
						</div>
					</header>

					<main>
						<div class="space-y-4">
							{game.guesses.map((guess, guessIndex) => (
								<div key={`guess-number-${guessIndex}`} class="grid grid-cols-5 gap-4">
									{guess.letters.map((letter) => (
										<input
											key={`guess-${guessIndex}-letter-${letter.id}`}
											readOnly
											class={clsx(
												"inline-block aspect-square w-full border-4 text-center text-xl uppercase",
												{
													"border-green-500 bg-green-500 text-white":
														letter.state === LetterState.Match,
													"border-red-500 bg-red-500 text-white": letter.state === LetterState.Miss,
													"border-yellow-500 bg-yellow-500 text-white":
														letter.state === LetterState.Present,
													"border-gray-400 text-white": letter.state === LetterState.Blank,
												},
											)}
											value={letter.letter}
											type="text"
											pattern="[a-zA-Z]{1}"
											maxLength={1}
											name="letter"
											aria-label={`letter ${guessIndex + 1}`}
										/>
									))}
								</div>
							))}

							<Keyboard board={game.keyboardWithStatus} />
						</div>
					</main>
				</div>
			</Document>
		)
	}
}
