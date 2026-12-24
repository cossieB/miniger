import type { SortingState } from "@tanstack/solid-table"
import { createSignal } from "solid-js"

/** How the actors table is sorted. Kept outside the table so it survives leaving the page, and saved in the session. */
export const [actorsSort, setActorsSort] = createSignal<SortingState>([])
