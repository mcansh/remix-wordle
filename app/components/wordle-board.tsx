import { clientEntry } from "remix/component"
import type { Handle } from "remix/component"

import { GuessForm } from "#app/components/form.tsx"
import { Keyboard } from "#app/components/keyboard.tsx"
import { LETTER_INPUTS } from "#app/constants.ts"
import type { GameBoard } from "#app/models/game.ts"

type WordleBoardProps = {
	currentGuess: number
	guesses: GameBoard["guesses"]
	keyboard: GameBoard["keyboardWithStatus"]
	error?: string
	cheat?: boolean
	interactive: boolean
	draft?: Array<string>
}

function emptyLetters() {
	return Array.from({ length: LETTER_INPUTS.length }, () => "")
}

function lettersFromDraft(draft?: Array<string>) {
	return LETTER_INPUTS.map((index) => draft?.[index] ?? "")
}

function firstEmptyIndex(letters: Array<string>) {
	let index = letters.findIndex((value) => value === "")
	return index === -1 ? LETTER_INPUTS.length - 1 : index
}

function hasFilledLetterAfter(letters: Array<string>, index: number) {
	return letters.slice(index + 1).some((value) => value !== "")
}

function sameDraft(left?: Array<string>, right?: Array<string>) {
	if (left === right) return true
	if (!left || !right || left.length !== right.length) return false
	return left.every((value, index) => value === right[index])
}

export const WordleBoard = clientEntry(
	import.meta.url,
	function WordleBoard(handle: Handle<WordleBoardProps>) {
		let letters = lettersFromDraft(handle.props.draft)
		let activeIndex = firstEmptyIndex(letters)
		let lastGuessIndex = handle.props.currentGuess
		let lastDraft = handle.props.draft
		let formNode: HTMLFormElement | undefined
		let inputNodes: Array<HTMLInputElement | undefined> = []

		function focusIndex(index: number, { select = false, virtual = false } = {}) {
			handle.queueTask(() => {
				let node = inputNodes[index]
				if (!node) return
				if (virtual && !formNode?.matches(":focus-within")) return
				node.focus({ preventScroll: virtual })
				if (select) node.select()
			})
		}

		function handleLetterInput(index: number, raw: string) {
			let next = raw.slice(-1)
			letters[index] = next
			if (next !== "" && index < LETTER_INPUTS.length - 1) {
				activeIndex = index + 1
				handle.update()
				focusIndex(activeIndex, { select: true })
			} else {
				activeIndex = index
				handle.update()
			}
		}

		function handleVirtualLetter(letter: string) {
			let input = inputNodes[activeIndex]
			let hasSelection = input?.matches(":focus") && input.selectionStart !== input.selectionEnd
			let targetIndex =
				hasSelection || letters[activeIndex] === ""
					? activeIndex
					: letters.findIndex((value) => value === "")
			if (targetIndex === -1) return

			letters[targetIndex] = letter
			activeIndex = Math.min(targetIndex + 1, LETTER_INPUTS.length - 1)
			handle.update()
			focusIndex(activeIndex, { virtual: true })
		}

		function handleBackspace(index: number, virtual = false) {
			let clearedCurrent = letters[index] !== ""
			if (clearedCurrent) {
				letters[index] = ""
			} else if (virtual && !hasFilledLetterAfter(letters, index) && index > 0) {
				letters[index - 1] = ""
			}
			if (!hasFilledLetterAfter(letters, index) && index > 0) {
				activeIndex = index - 1
				handle.update()
				focusIndex(activeIndex, { select: true, virtual })
				return
			}
			activeIndex = index
			handle.update()
			focusIndex(activeIndex, { virtual })
		}

		function handleSubmit() {
			formNode?.requestSubmit()
		}

		return () => {
			let { currentGuess, guesses, keyboard, error, cheat, interactive, draft } = handle.props

			if (currentGuess !== lastGuessIndex || !sameDraft(draft, lastDraft)) {
				lastGuessIndex = currentGuess
				lastDraft = draft
				letters = draft ? lettersFromDraft(draft) : emptyLetters()
				activeIndex = firstEmptyIndex(letters)
			}

			return (
				<>
					<div class="mx-auto max-w-sm space-y-4">
						{guesses.map((guess, guessIndex) => {
							if (currentGuess === guessIndex) {
								return (
									<div data-rmx-key={`current-guess-${guessIndex}`}>
										<GuessForm
											currentGuess={currentGuess}
											error={error}
											cheat={cheat}
											letters={letters}
											formRef={(node) => {
												formNode = node
											}}
											inputRef={(index, node) => {
												inputNodes[index] = node
											}}
											onLetterInput={handleLetterInput}
											onBackspace={handleBackspace}
											onFocusLetter={(index) => {
												activeIndex = index
											}}
										/>
									</div>
								)
							}

							return (
								<div key={`guess-number-${guessIndex}`} class="grid grid-cols-5 gap-4">
									{guess.letters.map((letter) => (
										<input
											key={`guess-${guessIndex}-letter-${letter.id}`}
											readOnly
											data-state={letter.state}
											class="inline-block aspect-square w-full border-4 text-center text-xl text-white uppercase data-[state=Blank]:border-gray-400 data-[state=Match]:border-green-500 data-[state=Match]:bg-green-500 data-[state=Miss]:border-red-500 data-[state=Miss]:bg-red-500 data-[state=Present]:border-yellow-500 data-[state=Present]:bg-yellow-500"
											value={letter.letter}
											type="text"
											pattern="[a-zA-Z]{1}"
											maxLength={1}
											tabIndex={-1}
											name="letter"
											aria-label={`letter ${guessIndex + 1}`}
										/>
									))}
								</div>
							)
						})}

						<input
							enterKeyHint="send"
							form="current-guess"
							type="submit"
							class="inline-flex w-full justify-center rounded-md border border-transparent bg-indigo-600 px-4 py-2 text-base font-medium text-white shadow-sm hover:bg-indigo-700 focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:outline-none sm:text-sm"
							value="Submit Guess"
						/>
					</div>

					<Keyboard
						board={keyboard}
						onLetter={interactive ? handleVirtualLetter : undefined}
						onBackspace={interactive ? () => handleBackspace(activeIndex, true) : undefined}
						onEnter={interactive ? handleSubmit : undefined}
					/>
				</>
			)
		}
	},
)
