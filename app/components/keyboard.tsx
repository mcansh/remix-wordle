import { clsx } from "clsx"
import { on } from "remix/component"
import type { Handle } from "remix/component"

import type { keyboardWithStatus } from "#app/utils/game.ts"

type KeyboardProps = {
	board: ReturnType<typeof keyboardWithStatus>
	onLetter?: (letter: string) => void
	onBackspace?: () => void
	onEnter?: () => void
}

const preventFocusSteal = on<HTMLButtonElement>("pointerdown", (event) => {
	event.preventDefault()
})

export function Keyboard(handle: Handle<KeyboardProps>) {
	return () => {
		let { board, onLetter, onBackspace, onEnter } = handle.props
		let interactive = Boolean(onLetter || onBackspace || onEnter)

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
							{interactive && isBottomRow && onEnter ? (
								<button
									type="button"
									class="flex h-10 cursor-pointer items-center justify-center rounded bg-gray-500 px-3 text-xs font-semibold text-white uppercase select-none hover:brightness-95 active:brightness-90"
									mix={[preventFocusSteal, on("click", onEnter)]}
								>
									Enter
								</button>
							) : null}
							{row.map((letter) =>
								interactive && onLetter ? (
									<button
										type="button"
										data-state={letter.state}
										class="flex size-10 cursor-pointer items-center justify-center rounded text-center text-white uppercase select-none hover:brightness-95 active:brightness-90 data-[state=Blank]:bg-gray-400 data-[state=Match]:bg-green-500 data-[state=Miss]:bg-red-500 data-[state=Present]:bg-yellow-500"
										key={`keyboard-letter-${letter.letter}`}
										mix={[preventFocusSteal, on("click", () => onLetter(letter.letter))]}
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
							{interactive && isBottomRow && onBackspace ? (
								<button
									type="button"
									aria-label="Backspace"
									class="flex h-10 cursor-pointer items-center justify-center rounded bg-gray-500 px-3 text-sm font-semibold text-white select-none hover:brightness-95 active:brightness-90"
									mix={[preventFocusSteal, on("click", onBackspace)]}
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
}
