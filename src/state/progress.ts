import { createStore } from "solid-js/store"
import type { Progress } from "~/repositories/progressRepository"

/**
 * A copy of `film_progress` by film id, so what is on screen follows what is saved.
 * The repository keeps it up to date.
 */
export const [progressByFilm, setProgressByFilm] = createStore<Record<number, Progress | undefined>>({})
