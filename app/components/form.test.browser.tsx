import { expect } from "remix/assert"
import { describe, it } from "remix/test"

import { renderBoard } from "./wordle-board.fixture.tsx"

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
	it("limits each letter input to one character", async (t) => {
		let { inputs } = renderBoard(t, 1)
		for (let input of inputs) {
			expect(input.maxLength).toBe(1)
		}
	})

	it("selects the next letter after input", async (t) => {
		let { act, letter } = renderBoard(t, 1)
		await typeLetter(act, letter(1), "a")
		expect(document.activeElement).toBe(letter(2))
	})

	it("clears the current letter and selects the previous letter on Backspace", async (t) => {
		let { act, letter } = renderBoard(t, 1)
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
		let { act, letter } = renderBoard(t, 1)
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
		let { act, letter } = renderBoard(t, 1)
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
