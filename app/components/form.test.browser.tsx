import { expect } from "remix/assert"
import { render } from "remix/component/test"
import type { TestContext } from "remix/test"
import { describe, it } from "remix/test"

import { GuessForm } from "./form.tsx"

function renderGuessForm(t: TestContext) {
	let { $, act, cleanup } = render(<GuessForm currentGuess={0} />)
	t.after(cleanup)
	let first = $('input[aria-label="letter 1"]')
	let second = $('input[aria-label="letter 2"]')
	if (!(first instanceof HTMLInputElement) || !(second instanceof HTMLInputElement)) {
		throw new Error("Expected letter inputs")
	}
	return { act, first, second }
}

describe("GuessForm", () => {
	it("selects the next letter after input", async (t) => {
		let { act, first, second } = renderGuessForm(t)
		first.focus()
		await act(() => {
			first.value = "a"
			first.dispatchEvent(new InputEvent("input", { bubbles: true, data: "a" }))
		})
		expect(document.activeElement).toBe(second)
	})

	it("clears the current letter and selects the previous letter on Backspace", async (t) => {
		let { act, first, second } = renderGuessForm(t)
		first.value = "a"
		second.value = "b"
		second.focus()
		await act(() => {
			second.dispatchEvent(
				new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true }),
			)
		})
		expect(second.value).toBe("")
		expect(document.activeElement).toBe(first)
		expect(first.value).toBe("a")
		expect(first.selectionStart).toBe(0)
		expect(first.selectionEnd).toBe(1)
	})
})
