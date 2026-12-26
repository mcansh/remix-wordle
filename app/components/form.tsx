import clsx from "clsx"
import { on, ref } from "remix/component"
import type { Handle } from "remix/component"

import { LETTER_INPUTS } from "#app/constants.ts"
import { routes } from "#app/routes.ts"

import { LetterInput } from "./letter-input.tsx"

type GuessFormProps = {
	currentGuess: number
	error?: string
	cheat?: boolean
	letters?: Array<string>
	formRef?: (node: HTMLFormElement | undefined) => void
	inputRef?: (index: number, node: HTMLInputElement | undefined) => void
	onLetterInput?: (index: number, value: string) => void
	onBackspace?: (index: number) => void
	onFocusLetter?: (index: number) => void
}

function hasFilledLetterAfter(input: HTMLInputElement) {
	let sibling = input.nextElementSibling
	while (sibling) {
		if (sibling instanceof HTMLInputElement && sibling.type === "text" && sibling.value !== "") {
			return true
		}
		sibling = sibling.nextElementSibling
	}
	return false
}

export function GuessForm(handle: Handle<GuessFormProps>) {
	return () => {
		let {
			currentGuess,
			cheat,
			error,
			letters,
			formRef,
			inputRef,
			onLetterInput,
			onBackspace,
			onFocusLetter,
		} = handle.props
		let controlled = Boolean(letters || onLetterInput || onBackspace || onFocusLetter)

		return (
			<form
				method="POST"
				action={routes.home.action.href()}
				key={`current-guess-${currentGuess}`}
				class={clsx("grid grid-cols-5 gap-4", error ? "guess-row-shake" : undefined)}
				id="current-guess"
				autoComplete="off"
				mix={[
					...(formRef
						? [
								ref<HTMLFormElement>((node, signal) => {
									formRef(node)
									signal.addEventListener("abort", () => {
										formRef(undefined)
									})
								}),
							]
						: []),
					...(!controlled
						? [
								on<HTMLFormElement, "keydown">("keydown", (event) => {
									if (event.key === "Backspace") {
										let focusedInput = event.currentTarget.querySelector("input:focus")
										if (focusedInput instanceof HTMLInputElement) {
											let filledLetterLater = hasFilledLetterAfter(focusedInput)
											if (focusedInput.value !== "") {
												focusedInput.value = ""
											}
											event.preventDefault()
											if (filledLetterLater) {
												return
											}
											if (focusedInput.previousElementSibling) {
												let previousInput = focusedInput.previousElementSibling
												if (previousInput instanceof HTMLInputElement) {
													previousInput.select()
												}
											}
											return
										}
										event.preventDefault()
									}
								}),
								on<HTMLFormElement, "input">("input", (event) => {
									let target = event.target
									if (!(target instanceof HTMLInputElement)) return
									if (target.value === "") return
									if (target.nextElementSibling) {
										let nextInput = target.nextElementSibling
										if (nextInput instanceof HTMLInputElement) {
											nextInput.select()
										}
									}
								}),
							]
						: []),
				]}
			>
				{cheat ? <input type="hidden" name="cheat" value="true" /> : null}
				{LETTER_INPUTS.map((index) => (
					<LetterInput
						key={`input-number-${index}`}
						index={index}
						errorMessage={error}
						value={letters?.[index]}
						inputRef={inputRef ? (node) => inputRef(index, node) : undefined}
						onInput={onLetterInput ? (value) => onLetterInput(index, value) : undefined}
						onBackspace={onBackspace ? () => onBackspace(index) : undefined}
						onFocus={onFocusLetter ? () => onFocusLetter(index) : undefined}
					/>
				))}
			</form>
		)
	}
}
