import type { Rating } from "@osutourney/contracts/community"

export const FILTER_KEYS = ["q", "visibility"] as const

export const isRating = (value: unknown): value is Rating => typeof value === "object" && value !== null
