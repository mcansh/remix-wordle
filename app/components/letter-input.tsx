import clsx from "clsx"
import { on, ref } from "remix/component"
import type { Handle } from "remix/component"

type LetterInputProps = {
	errorMessage?: string | null
	index: number
	value?: string
	inputRef?: (node: HTMLInputElement | undefined) => void
	onInput?: (value: string) => void
	onBackspace?: () => void
	onFocus?: () => void
}

export function LetterInput(handle: Handle<LetterInputProps>) {
	return () => {
		let { errorMessage, index, value, inputRef, onInput, onBackspace, onFocus } = handle.props
		return (
			<input
				class={clsx(
					"inline-block aspect-square w-full border-4 text-center text-xl uppercase",
					errorMessage ? "border-red-500" : "border-gray-900 empty:border-gray-400",
				)}
				type="text"
				pattern="[a-zA-Z]{1}"
				maxLength={1}
				name="letter"
				aria-label={`letter ${index + 1}`}
				placeholder=" "
				autoFocus={index === 0}
				value={value}
				mix={[
					...(inputRef
						? [
								ref<HTMLInputElement>((node, signal) => {
									inputRef(node)
									signal.addEventListener("abort", () => {
										inputRef(undefined)
									})
								}),
							]
						: []),
					...(onInput
						? [
								on<HTMLInputElement, "input">("input", (event) => {
									onInput(event.currentTarget.value)
								}),
							]
						: []),
					...(onBackspace
						? [
								on<HTMLInputElement, "keydown">("keydown", (event) => {
									if (event.key === "Backspace") {
										event.preventDefault()
										onBackspace()
									}
								}),
							]
						: []),
					...(onFocus
						? [
								on<HTMLInputElement, "focus">("focus", () => {
									onFocus()
								}),
							]
						: []),
				]}
			/>
		)
	}
}
