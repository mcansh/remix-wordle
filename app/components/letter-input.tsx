import clsx from "clsx"
import type { Handle } from "remix/component"

type LetterInputProps = {
	errorMessage?: string | null
	index: number
	value?: string
}

export function LetterInput(handle: Handle<LetterInputProps>) {
	return () => {
		let { errorMessage, index, value } = handle.props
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
			/>
		)
	}
}
