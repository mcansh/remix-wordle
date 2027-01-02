import { expect } from "remix/assert"
import { describe, it } from "remix/test"

import { shareGuessLabel } from "#app/components/game-over-modal.tsx"

describe("shareGuessLabel", () => {
	it("labels a win with no recorded guesses as Won", () => {
		expect(shareGuessLabel(true, 0, 6)).toBe("Won")
	})

	it("keeps the guess count for a recorded win and a loss", () => {
		expect(shareGuessLabel(true, 3, 6)).toBe("3/6")
		expect(shareGuessLabel(false, 6, 6)).toBe("X/6")
	})
})
