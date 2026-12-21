import { createStore } from "solid-js/store"
import { DEFAULT_SETTINGS, type Settings } from "~/features/settings/schema"
import { setInfoToastDuration } from "./status"

/**
 * The settings, as the main window last read them. They live in the database; this copy is for
 * code that needs a setting straight away, such as a double-click.
 */
export const [preferences, setPreferences] = createStore<Settings>({ ...DEFAULT_SETTINGS })

/** Called at startup and whenever the settings window says something changed. */
export function applySettings(settings: Settings) {
    setPreferences(settings)
    setInfoToastDuration(settings.toastSeconds * 1000)
}
