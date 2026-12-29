import { expect } from "remix/assert"
import { renderToString } from "remix/component/server"
import { describe, it } from "remix/test"

import { LETTER_INPUTS } from "#app/constants.ts"

import { GuessForm } from "./form.tsx"

function noop() {}

const props = {
	currentGuess: 0,
	letters: LETTER_INPUTS.map(() => ""),
	formRef: noop,
	inputRef: noop,
	onLetterInput: noop,
	onBackspace: noop,
	onFocusLetter: noop,
}

describe("GuessForm", () => {
	it("renders one input per letter", async () => {
		let html = await renderToString(<GuessForm {...props} />)
		expect(html.match(/<input[^>]*name="letter"/g)?.length ?? 0).toBe(LETTER_INPUTS.length)
	})

	it("renders inputs with correct labels", async () => {
		let html = await renderToString(<GuessForm {...props} />)

		for (let i = 1; i <= 5; i++) {
			expect(html).toContain(`aria-label="letter ${i}"`)
		}
	})

	it("renders form with correct attributes", async () => {
		let html = await renderToString(<GuessForm {...props} />)

		expect(html).toContain('method="POST"')
		expect(html).toMatch(/autoComplete="off"|autocomplete="off"/)
		expect(html).toContain('id="current-guess"')
		expect(html).toContain('action="/"')
	})

	it("renders cheat input when cheat prop is true", async () => {
		let html = await renderToString(<GuessForm {...props} cheat={true} />)

		expect(html).toContain('name="cheat"')
		expect(html).toContain('value="true"')
		expect(html).toContain('type="hidden"')
	})

	it("does not render cheat input when cheat prop is false", async () => {
		let html = await renderToString(<GuessForm {...props} cheat={false} />)

		expect(html.includes('name="cheat"')).toBe(false)
	})

	it("does not render cheat input when cheat prop is undefined", async () => {
		let html = await renderToString(<GuessForm {...props} />)

		expect(html.includes('name="cheat"')).toBe(false)
	})

	it("passes error message to letter inputs", async () => {
		let html = await renderToString(<GuessForm {...props} error="invalid word" />)

		expect(html).toContain("border-red-500")
		expect(html).toContain("guess-row-shake")
	})

	it("keeps rejected letters in the inputs", async () => {
		let html = await renderToString(
			<GuessForm
				{...props}
				error="ZZZZZ is not a valid word"
				letters={["z", "z", "z", "z", "z"]}
			/>,
		)

		expect(html.match(/value="z"/g)?.length ?? 0).toBe(5)
		expect(html).toContain("guess-row-shake")
	})

	it("does not shake a row that has no error", async () => {
		let html = await renderToString(<GuessForm {...props} letters={["a"]} />)

		expect(html).toContain('value="a"')
		expect(html.includes('value="undefined"')).toBe(false)
		expect(html.includes("guess-row-shake")).toBe(false)
	})

	it("first input has auto focus", async () => {
		let html = await renderToString(<GuessForm {...props} />)

		expect(html).toMatch(/autofocus|autoFocus/)
	})

	it("has correct input attributes", async () => {
		let html = await renderToString(<GuessForm {...props} />)

		expect(html).toContain('type="text"')
		expect(html).toContain('pattern="[a-zA-Z]{1}"')
		expect(html).toMatch(/maxLength="1"|maxlength="1"/)
	})
})
