import { expect } from "remix/assert"
import { render } from "remix/component/test"
import type { TestContext } from "remix/test"
import { describe, it } from "remix/test"

import { WordleBoard } from "./wordle-board.tsx"

const EMPTY_BOARD = (
	[
		["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
		["a", "s", "d", "f", "g", "h", "j", "k", "l"],
		["z", "x", "c", "v", "b", "n", "m"],
	] as const
).map((row) => row.map((letter) => ({ letter, state: "Blank" as const })))

const EMPTY_GUESSES = Array.from({ length: 6 }, (_, row) => ({
	letters: Array.from({ length: 5 }, (_, col) => ({
		id: `blank-${row}-${col}`,
		letter: "",
		state: "Blank" as const,
	})),
}))

function renderBoard(t: TestContext) {
	let { $, act, cleanup } = render(
		<WordleBoard
			currentGuess={1}
			guesses={EMPTY_GUESSES}
			keyboard={EMPTY_BOARD}
			interactive={true}
		/>,
	)
	t.after(cleanup)

	function letter(index: number) {
		let input = $(`#current-guess input[aria-label="letter ${index}"]`)
		if (!(input instanceof HTMLInputElement)) {
			throw new Error("Expected letter inputs")
		}
		return input
	}

	return { act, letter }
}

async function typeLetter(
	act: (fn: () => void) => Promise<void>,
	input: HTMLInputElement,
	value: string,
) {
	input.focus()
	await act(() => {
		input.value = value
		input.dispatchEvent(new InputEvent("input", { bubbles: true, data: value }))
	})
}

describe("WordleBoard letter input", () => {
	it("selects the next letter after input", async (t) => {
		let { act, letter } = renderBoard(t)
		await typeLetter(act, letter(1), "a")
		expect(document.activeElement).toBe(letter(2))
	})

	it("clears the current letter and selects the previous letter on Backspace", async (t) => {
		let { act, letter } = renderBoard(t)
		await typeLetter(act, letter(1), "a")
		await typeLetter(act, letter(2), "b")
		letter(2).focus()
		await act(() => {
			letter(2).dispatchEvent(
				new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }),
			)
		})
		expect(letter(2).value).toBe("")
		expect(document.activeElement).toBe(letter(1))
		expect(letter(1).value).toBe("a")
		expect(letter(1).selectionStart).toBe(0)
		expect(letter(1).selectionEnd).toBe(1)
	})

	it("clears the current letter without rewinding focus when a later letter is filled", async (t) => {
		let { act, letter } = renderBoard(t)
		await typeLetter(act, letter(1), "a")
		await typeLetter(act, letter(2), "b")
		await typeLetter(act, letter(3), "c")
		letter(2).focus()
		await act(() => {
			letter(2).dispatchEvent(
				new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }),
			)
		})
		expect(letter(2).value).toBe("")
		expect(letter(3).value).toBe("c")
		expect(letter(1).value).toBe("a")
		expect(document.activeElement).toBe(letter(2))
	})

	it("keeps focus when Backspace is pressed on an empty letter and a later letter is filled", async (t) => {
		let { act, letter } = renderBoard(t)
		await typeLetter(act, letter(1), "a")
		await typeLetter(act, letter(3), "c")
		letter(2).focus()
		await act(() => {
			letter(2).dispatchEvent(
				new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }),
			)
		})
		expect(letter(2).value).toBe("")
		expect(letter(3).value).toBe("c")
		expect(letter(1).value).toBe("a")
		expect(document.activeElement).toBe(letter(2))
	})
})
