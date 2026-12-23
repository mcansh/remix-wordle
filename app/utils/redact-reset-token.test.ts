import { expect } from "remix/assert"
import { describe, it } from "remix/test"

import { redactResetToken } from "./redact-reset-token.ts"

describe("redactResetToken", () => {
	it("removes a reset token from a request log line", () => {
		expect(
			redactResetToken(
				"[23/Dec/2026:15:02:24 +0000] GET /reset-password/RA52F3ULklAOYfPVZfjmsacAx_mNkl9uCZ1H_53HCpU 200 -",
			),
		).toBe("[23/Dec/2026:15:02:24 +0000] GET /reset-password/[redacted] 200 -")
	})
})
