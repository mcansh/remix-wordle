import * as s from "remix/data-schema"
import { minLength } from "remix/data-schema/checks"

const envSchema = s.object({
	SESSION_SECRET: s.string().pipe(minLength(1)),
	DATABASE_URL: s.string().pipe(minLength(1)),
	REDIS_URL: s.string().pipe(minLength(1)),
	NODE_ENV: s.enum_(["development", "production", "test"]),
	AWS_REGION: s.defaulted(s.string().pipe(minLength(1)), "us-east-1"),
	AWS_ACCESS_KEY_ID: s.optional(s.string()),
	AWS_SECRET_ACCESS_KEY: s.optional(s.string()),
	AWS_SES_CONFIGURATION_SET: s.defaulted(s.string(), "wordle-ses"),
	EMAIL_FROM: s.defaulted(s.string().pipe(minLength(1)), "noreply@wordle.mcan.sh"),
	EMAIL_REPLY_TO: s.optional(s.string()),
	APP_URL: s.optional(s.string()),
})

export const env = s.parse(envSchema, process.env)
