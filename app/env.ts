import * as s from "remix/data-schema"
import { minLength } from "remix/data-schema/checks"

const envSchema = s.object({
	SESSION_SECRET: s.string().pipe(minLength(1)),
	DATABASE_URL: s.string().pipe(minLength(1)),
	REDIS_URL: s.string().pipe(minLength(1)),
	NODE_ENV: s.enum_(["development", "production", "test"]),
	POSTMARK_SERVER_TOKEN: s.optional(s.string()),
	EMAIL_FROM: s.defaulted(s.string().pipe(minLength(1)), "noreply@wordle.mcan.sh"),
	APP_URL: s.optional(s.string()),
})

export const env = s.parse(envSchema, process.env)
