import { loadEnvFile } from "node:process"

try {
	loadEnvFile(".env")
} catch {}

process.env.SESSION_SECRET ??= "thisisaverysecuresecret1234567890"
process.env.DATABASE_URL ??= "postgresql://postgres:password@localhost:5432/remix_wordle_test"
process.env.REDIS_URL ??= "redis://localhost:6379"
process.env.NODE_ENV ??= "test"
process.env.AWS_ACCESS_KEY_ID ??= "test-access-key"
process.env.AWS_SECRET_ACCESS_KEY ??= "test-secret-key"
process.env.AWS_REGION ??= "us-east-1"
process.env.AWS_SES_CONFIGURATION_SET = "wordle-ses"
process.env.EMAIL_FROM ??= "noreply@wordle.mcan.sh"

export function globalSetup() {}
