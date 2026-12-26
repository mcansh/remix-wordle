import { expect } from "remix/assert"
import { render } from "remix/component/test"
import { describe, it } from "remix/test"

import { Keyboard } from "./keyboard.tsx"
import { WordleBoard } from "./wordle-board.tsx"

const KEYBOARD_ROWS = [
	["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
	["a", "s", "d", "f", "g", "h", "j", "k", "l"],
	["z", "x", "c", "v", "b", "n", "m"],
] as const

const EMPTY_BOARD = KEYBOARD_ROWS.map((row) =>
	row.map((letter) => ({ letter, state: "Blank" as const })),
)

const EMPTY_GUESSES = Array.from({ length: 6 }, (_, row) => ({
	letters: Array.from({ length: 5 }, (_, col) => ({
		id: `blank-${row}-${col}`,
		letter: "",
		state: "Blank" as const,
	})),
}))

describe("WordleBoard virtual keyboard", () => {
	it("fills letters, deletes with Backspace, and submits with Enter", async (t) => {
		let submitted = false

		let { container, act, cleanup } = render(
			<WordleBoard
				currentGuess={0}
				guesses={EMPTY_GUESSES}
				keyboard={EMPTY_BOARD}
				interactive={true}
			/>,
		)
		t.after(cleanup)

		let form = container.querySelector("#current-guess")
		expect(form).toBeInstanceOf(HTMLFormElement)
		if (!(form instanceof HTMLFormElement)) {
			throw new Error("Expected #current-guess form")
		}

		form.addEventListener("submit", (event) => {
			event.preventDefault()
			submitted = true
		})

		let inputs = Array.from(form.querySelectorAll<HTMLInputElement>('input[name="letter"]'))
		expect(inputs.length).toBe(5)

		function keyButton(label: string) {
			let buttons = Array.from(container.querySelectorAll("button"))
			let match = buttons.find(
				(button) =>
					button.getAttribute("aria-label")?.toLowerCase() === label.toLowerCase() ||
					button.textContent?.trim().toLowerCase() === label.toLowerCase(),
			)
			if (!match) {
				throw new Error(`Could not find virtual key "${label}"`)
			}
			return match
		}

		for (let ch of "climbx") {
			await act(() => {
				keyButton(ch).click()
			})
		}

		expect(inputs.map((input) => input.value).join("")).toBe("climb")

		await act(() => {
			keyButton("Backspace").click()
		})
		await act(() => {
			keyButton("Backspace").click()
		})

		expect(inputs.map((input) => input.value).join("")).toBe("cli")

		await act(() => {
			keyButton("m").click()
		})
		await act(() => {
			keyButton("b").click()
		})

		expect(inputs.map((input) => input.value).join("")).toBe("climb")

		await act(() => {
			inputs[2]?.select()
			keyButton("u").click()
		})
		expect(inputs.map((input) => input.value).join("")).toBe("clumb")

		await act(() => {
			keyButton("Enter").click()
		})

		expect(submitted).toBe(true)
	})

	it("deletes the previous letter on the first virtual Backspace after a partial guess", async (t) => {
		let { container, act, cleanup } = render(
			<WordleBoard
				currentGuess={0}
				guesses={EMPTY_GUESSES}
				keyboard={EMPTY_BOARD}
				interactive={true}
			/>,
		)
		t.after(cleanup)

		let form = container.querySelector("#current-guess")
		expect(form).toBeInstanceOf(HTMLFormElement)
		if (!(form instanceof HTMLFormElement)) {
			throw new Error("Expected #current-guess form")
		}

		let inputs = Array.from(form.querySelectorAll<HTMLInputElement>('input[name="letter"]'))
		expect(inputs.length).toBe(5)

		function keyButton(label: string) {
			let buttons = Array.from(container.querySelectorAll("button"))
			let match = buttons.find(
				(button) =>
					button.getAttribute("aria-label")?.toLowerCase() === label.toLowerCase() ||
					button.textContent?.trim().toLowerCase() === label.toLowerCase(),
			)
			if (!match) {
				throw new Error(`Could not find virtual key "${label}"`)
			}
			return match
		}

		await act(() => {
			keyButton("a").click()
		})
		await act(() => {
			keyButton("b").click()
		})
		expect(inputs.map((input) => input.value).join("")).toBe("ab")

		await act(() => {
			keyButton("Backspace").click()
		})
		expect(inputs.map((input) => input.value).join("")).toBe("a")

		await act(() => {
			keyButton("b").click()
		})
		await act(() => {
			keyButton("c").click()
		})
		expect(inputs.map((input) => input.value).join("")).toBe("abc")

		await act(() => {
			inputs[1]?.focus()
			keyButton("Backspace").click()
		})
		expect(inputs.map((input) => input.value).join("")).toBe("ac")
		expect(inputs[1]?.matches(":focus")).toBe(true)
	})

	it("renders read-only tiles without buttons when callbacks are omitted", async (t) => {
		let { container, cleanup } = render(<Keyboard board={EMPTY_BOARD} />)
		t.after(cleanup)

		expect(container.querySelectorAll("button").length).toBe(0)
		expect(container.querySelectorAll("[data-state]").length).toBe(26)
	})
})
