import * as s from "remix/data-schema"
import { minLength } from "remix/data-schema/checks"

import {
	DEFAULT_EMAIL_FROM,
	DEFAULT_SES_CONFIGURATION_SET,
	DEFAULT_SES_REGION,
} from "#app/utils/email/config.ts"

const envSchema = s.object({
	SESSION_SECRET: s.string().pipe(minLength(1)),
	DATABASE_URL: s.string().pipe(minLength(1)),
	REDIS_URL: s.string().pipe(minLength(1)),
	NODE_ENV: s.enum_(["development", "production", "test"]),
	AWS_REGION: s.defaulted(s.string().pipe(minLength(1)), DEFAULT_SES_REGION),
	AWS_ACCESS_KEY_ID: s.optional(s.string()),
	AWS_SECRET_ACCESS_KEY: s.optional(s.string()),
	AWS_SES_CONFIGURATION_SET: s.defaulted(s.string(), DEFAULT_SES_CONFIGURATION_SET),
	EMAIL_FROM: s.defaulted(s.string().pipe(minLength(1)), DEFAULT_EMAIL_FROM),
	EMAIL_REPLY_TO: s.optional(s.string()),
	APP_URL: s.optional(s.string()),
})

export const env = s.parse(envSchema, process.env)
