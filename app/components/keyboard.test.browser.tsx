import { expect } from "remix/assert"
import { render } from "remix/component/test"
import { describe, it } from "remix/test"

import { GuessForm } from "./form.tsx"
import { Keyboard } from "./keyboard.tsx"

const KEYBOARD_ROWS = [
	["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"],
	["a", "s", "d", "f", "g", "h", "j", "k", "l"],
	["z", "x", "c", "v", "b", "n", "m"],
] as const

const EMPTY_BOARD = KEYBOARD_ROWS.map((row) =>
	row.map((letter) => ({ letter, state: "Blank" as const })),
)

describe("Keyboard", () => {
	it("fills letters, deletes with Backspace, and submits with Enter", async (t) => {
		let submitted = false

		let { container, act, cleanup } = render(
			<div>
				<GuessForm currentGuess={0} />
				<Keyboard board={EMPTY_BOARD} formId="current-guess" />
			</div>,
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

		await act(() => {
			for (let ch of "climbx") {
				keyButton(ch).click()
			}
		})

		expect(inputs.map((input) => input.value).join("")).toBe("climb")

		await act(() => {
			keyButton("Backspace").click()
			keyButton("Backspace").click()
		})

		expect(inputs.map((input) => input.value).join("")).toBe("cli")

		await act(() => {
			keyButton("m").click()
			keyButton("b").click()
		})

		expect(inputs.map((input) => input.value).join("")).toBe("climb")

		await act(() => {
			keyButton("Enter").click()
		})

		expect(submitted).toBe(true)
	})

	it("renders read-only tiles without buttons when formId is omitted", async (t) => {
		let { container, cleanup } = render(<Keyboard board={EMPTY_BOARD} />)
		t.after(cleanup)

		expect(container.querySelectorAll("button").length).toBe(0)
		expect(container.querySelectorAll("[data-state]").length).toBe(26)
	})
})
