import { invoke } from "@tauri-apps/api/core"
import { state } from "~/state"
import { errorMessage } from "~/utils/errorMessage"

export async function createTempPlaylist(files: {title: string, path: string}[]) {
    try {
        if (files.length === 0) throw new Error("No files to create playlist")
        // the backend writes the temporary playlist and opens it, so the webview needs no "open any path" permission
        await invoke("open_in_default_player", { files })
    } catch (error) {
        state.status.error(errorMessage(error))
    }
}