import type { Handle } from "remix/component"

import { Document } from "#app/components/document.tsx"
import { GameOverModal } from "#app/components/game-over-modal.tsx"
import { WordleBoard } from "#app/components/wordle-board.tsx"
import { TOTAL_GUESSES } from "#app/constants.ts"
import type { GameBoard } from "#app/models/game.ts"

export function Page(
	handle: Handle<{
		url: URL
		showModal: boolean
		showWord?: string
		board: GameBoard
		error?: string
	}>,
) {
	return () => {
		let { showModal, showWord, board, error } = handle.props
		return (
			<Document url={handle.props.url} head={<title>Remix Wordle</title>}>
				{showModal ? (
					<GameOverModal
						currentGuess={board.currentGuess}
						guesses={board.guesses}
						totalGuesses={TOTAL_GUESSES}
						winner={board.status === "WON"}
						word={board.word || ""}
					/>
				) : null}

				<div class="h-full" aria-hidden={showModal ? true : undefined}>
					<header>
						<h1 class="py-4 text-center text-4xl font-semibold">Remix Wordle</h1>
						{!showModal && showWord ? (
							<h2 class="mb-4 text-center text-sm text-gray-700">Your word is {showWord}</h2>
						) : null}
					</header>

					<main>
						{error ? <div class="mb-4 text-center text-red-500">{error}</div> : null}
						<WordleBoard
							currentGuess={board.currentGuess}
							guesses={board.guesses}
							keyboard={board.keyboardWithStatus}
							error={error}
							cheat={!!showWord}
							interactive={!showModal}
						/>
					</main>
				</div>
			</Document>
		)
	}
}
