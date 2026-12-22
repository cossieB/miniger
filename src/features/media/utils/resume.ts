import type { Progress } from "~/repositories/progressRepository"

/** A position earlier than this isn't worth coming back to. */
export const MIN_REMEMBERED = 5
/** Within this many seconds of the end, or past this fraction of the film, it counts as watched. */
export const FINISHED_TAIL = 10
export const FINISHED_FRACTION = 0.95
/** How often the position is saved while a film plays. */
export const SAVE_EVERY_MS = 10_000

export function isFinished(position: number, duration: number) {
    return position >= duration * FINISHED_FRACTION || duration - position <= FINISHED_TAIL
}

/**
 * What to do with the position a film has reached: remember it, forget it (it hasn't really
 * been started, or it has been watched to the end), or leave things as they are (nothing is
 * known about the video yet).
 */
export function progressAction(position: number, duration: number): "save" | "clear" | "ignore" {
    if (!Number.isFinite(position) || !Number.isFinite(duration) || duration <= 0) return "ignore"
    if (position < MIN_REMEMBERED || isFinished(position, duration)) return "clear"
    return "save"
}

/** Where to carry on from, or `undefined` to start at the beginning. */
export function resumeAt(saved: Progress | undefined, duration: number): number | undefined {
    if (!saved || !Number.isFinite(duration) || duration <= 0) return undefined
    // a file that has been replaced or converted is not the one the position was saved for
    if (Math.abs(saved.duration - duration) > 1) return undefined
    if (saved.position < MIN_REMEMBERED || isFinished(saved.position, duration)) return undefined
    return saved.position
}

/** 754 seconds as `12:34`, and 3723 as `1:02:03`. */
export function formatTime(seconds: number) {
    const total = Math.max(0, Math.floor(seconds))
    const h = Math.floor(total / 3600)
    const m = Math.floor(total % 3600 / 60)
    const s = total % 60
    const two = (n: number) => String(n).padStart(2, "0")
    return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}
