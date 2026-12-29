import clsx from "clsx"
import { ref } from "remix/component"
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

		return (
			<form
				method="POST"
				action={routes.home.action.href()}
				key={`current-guess-${currentGuess}`}
				class={clsx("grid grid-cols-5 gap-4", error ? "guess-row-shake" : undefined)}
				id="current-guess"
				autoComplete="off"
				mix={
					formRef
						? [
								ref<HTMLFormElement>((node, signal) => {
									formRef(node)
									signal.addEventListener("abort", () => {
										formRef(undefined)
									})
								}),
							]
						: undefined
				}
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
