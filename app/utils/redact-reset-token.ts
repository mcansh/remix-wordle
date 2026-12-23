export function redactResetToken(message: string) {
	return message.replaceAll(/\/reset-password\/[A-Za-z0-9_-]+/g, "/reset-password/[redacted]")
}
