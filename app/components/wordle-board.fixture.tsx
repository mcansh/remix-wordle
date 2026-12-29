import { expect } from "remix/assert"
import { render } from "remix/component/test"
import type { TestContext } from "remix/test"

import { TOTAL_GUESSES, WORD_LENGTH } from "#app/constants.ts"

import { WordleBoard } from "./wordle-board.tsx"

const KEYBOARD_ROWS = [
	["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
	["a", "s", "d", "f", "g", "h", "j", "k", "l"],
	["z", "x", "c", "v", "b", "n", "m"],
] as const

export const EMPTY_BOARD = KEYBOARD_ROWS.map((row) =>
	row.map((letter) => ({ letter, state: "Blank" as const })),
)

const EMPTY_GUESSES = Array.from({ length: TOTAL_GUESSES }, (_, row) => ({
	letters: Array.from({ length: WORD_LENGTH }, (_, col) => ({
		id: `blank-${row}-${col}`,
		letter: "",
		state: "Blank" as const,
	})),
}))

export function renderBoard(t: TestContext, currentGuess = 0) {
	let { $, container, act, cleanup } = render(
		<WordleBoard
			currentGuess={currentGuess}
			guesses={EMPTY_GUESSES}
			keyboard={EMPTY_BOARD}
			interactive={true}
		/>,
	)
	t.after(cleanup)

	let form = container.querySelector("#current-guess")
	if (!(form instanceof HTMLFormElement)) {
		throw new Error("Expected #current-guess form")
	}

	let inputs = Array.from(form.querySelectorAll<HTMLInputElement>('input[name="letter"]'))
	expect(inputs.length).toBe(WORD_LENGTH)

	function letter(index: number) {
		let input = $(`#current-guess input[aria-label="letter ${index}"]`)
		if (!(input instanceof HTMLInputElement)) throw new Error(`Missing letter ${index}`)
		return input
	}

	return { container, act, form, inputs, letter }
}
