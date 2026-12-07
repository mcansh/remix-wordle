import { clsx } from "clsx"
import { clientEntry, on } from "remix/component"
import type { Handle } from "remix/component"

import type { keyboardWithStatus } from "#app/utils/game.ts"

type KeyboardProps = {
	board: ReturnType<typeof keyboardWithStatus>
	formId?: string
}

function getLetterInputs(formId: string): {
	form: HTMLFormElement
	inputs: Array<HTMLInputElement>
} | null {
	let element = document.getElementById(formId)
	if (!(element instanceof HTMLFormElement)) return null
	let inputs = Array.from(element.querySelectorAll<HTMLInputElement>('input[name="letter"]'))
	if (inputs.length === 0) return null
	return { form: element, inputs }
}

function applyLetter(formId: string, letter: string) {
	let target = getLetterInputs(formId)
	if (!target) return
	let { inputs } = target

	let active = document.activeElement
	let activeInput =
		active instanceof HTMLInputElement && inputs.includes(active) ? active : undefined

	let input =
		activeInput &&
		(activeInput.value === "" || activeInput.selectionStart !== activeInput.selectionEnd)
			? activeInput
			: inputs.find((el) => el.value === "")

	if (!input) return

	input.value = letter
	input.dispatchEvent(new InputEvent("input", { bubbles: true, data: letter }))

	let index = inputs.indexOf(input)
	let nextInput = inputs.at(index + 1)
	if (nextInput) {
		nextInput.focus()
		nextInput.select()
	} else {
		input.focus()
	}
}

function applyBackspace(formId: string) {
	let target = getLetterInputs(formId)
	if (!target) return
	let { inputs } = target

	let active = document.activeElement
	let activeInput =
		active instanceof HTMLInputElement && inputs.includes(active) ? active : undefined

	let input: HTMLInputElement | undefined
	if (activeInput) {
		if (activeInput.value !== "") {
			input = activeInput
		} else {
			let index = inputs.indexOf(activeInput)
			input = index > 0 ? inputs.at(index - 1) : undefined
		}
	} else {
		for (let i = inputs.length - 1; i >= 0; i--) {
			let candidate = inputs.at(i)
			if (candidate && candidate.value !== "") {
				input = candidate
				break
			}
		}
	}

	if (!input) return

	input.value = ""
	input.dispatchEvent(new InputEvent("input", { bubbles: true }))
	input.focus()
}

function submitForm(formId: string) {
	let target = getLetterInputs(formId)
	if (!target) return
	target.form.requestSubmit()
}

const preventFocusSteal = on<HTMLButtonElement>("pointerdown", (event) => {
	event.preventDefault()
})

export const Keyboard = clientEntry(
	import.meta.url,
	function Keyboard(handle: Handle<KeyboardProps>) {
		return () => {
			let { board, formId } = handle.props
			return (
				<div class="mx-auto max-w-md pt-10" role="group" aria-label="Virtual keyboard">
					{board.map((row, index) => {
						let letters = row.map((letter) => letter.letter).join("")
						let isBottomRow = index === board.length - 1
						return (
							<div
								key={`keyboard-row-${letters}`}
								class={clsx("flex justify-center gap-2", { "mt-2": index > 0 })}
							>
								{formId && isBottomRow ? (
									<button
										type="button"
										class="flex h-10 cursor-pointer items-center justify-center rounded bg-gray-500 px-3 text-xs font-semibold text-white uppercase select-none hover:brightness-95 active:brightness-90"
										mix={[preventFocusSteal, on("click", () => submitForm(formId))]}
									>
										Enter
									</button>
								) : null}
								{row.map((letter) =>
									formId ? (
										<button
											type="button"
											data-state={letter.state}
											class="flex size-10 cursor-pointer items-center justify-center rounded text-center text-white uppercase select-none hover:brightness-95 active:brightness-90 data-[state=Blank]:bg-gray-400 data-[state=Match]:bg-green-500 data-[state=Miss]:bg-red-500 data-[state=Present]:bg-yellow-500"
											key={`keyboard-letter-${letter.letter}`}
											mix={[
												preventFocusSteal,
												on("click", () => applyLetter(formId, letter.letter)),
											]}
										>
											{letter.letter}
										</button>
									) : (
										<div
											data-state={letter.state}
											class="flex size-10 items-center justify-center rounded text-center text-white uppercase data-[state=Blank]:bg-gray-400 data-[state=Match]:bg-green-500 data-[state=Miss]:bg-red-500 data-[state=Present]:bg-yellow-500"
											key={`keyboard-letter-${letter.letter}`}
										>
											{letter.letter}
										</div>
									),
								)}
								{formId && isBottomRow ? (
									<button
										type="button"
										aria-label="Backspace"
										class="flex h-10 cursor-pointer items-center justify-center rounded bg-gray-500 px-3 text-sm font-semibold text-white select-none hover:brightness-95 active:brightness-90"
										mix={[preventFocusSteal, on("click", () => applyBackspace(formId))]}
									>
										⌫
									</button>
								) : null}
							</div>
						)
					})}
				</div>
			)
		}
	},
)
