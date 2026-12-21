import { invoke } from "@tauri-apps/api/core"
import { state } from "~/state"
import { preferences } from "~/state/preferences"
import { errorMessage } from "~/utils/errorMessage"

export async function createTempPlaylist(files: {title: string, path: string}[]) {
    try {
        if (files.length === 0) throw new Error("No files to create playlist")
        // the backend writes the temporary playlist and opens it, so the webview needs no "open any path" permission.
        // With no player chosen in the settings it uses the system's default.
        await invoke("open_in_default_player", { files, player: preferences.externalPlayer.trim() || null })
    } catch (error) {
        state.status.error(errorMessage(error))
    }
}