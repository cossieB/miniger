import { emit, listen } from "@tauri-apps/api/event"
import { getSettings } from "~/repositories/settingsRepository"
import type { Settings } from "./schema"

type Theme = Settings["theme"]

const CACHE_KEY = "theme"
const EVENT = "theme-changed"

function applyTheme(theme: Theme) {
    document.documentElement.dataset.theme = theme
    // only a copy, so the next window can paint in the right colours before the database answers
    localStorage.setItem(CACHE_KEY, theme)
}

/** Each window is its own webview, so each one calls this as it starts. */
export function initTheme() {
    const cached = localStorage.getItem(CACHE_KEY)
    if (cached) document.documentElement.dataset.theme = cached

    let changed = false
    listen<Theme>(EVENT, event => {
        changed = true
        applyTheme(event.payload)
    }).catch(error => console.error("Couldn't follow theme changes", error))

    getSettings().then(({ theme }) => {
        // a change made while this was loading is newer than what was read
        if (!changed) applyTheme(theme)
    })
}

/** Shows a theme in every open window. Saving it is up to the caller. */
export function broadcastTheme(theme: Theme) {
    applyTheme(theme)
    return emit(EVENT, theme).catch(error => console.error("Couldn't share the theme", error))
}
