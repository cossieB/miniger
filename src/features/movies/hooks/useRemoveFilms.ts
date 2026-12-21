import { useAction } from "@solidjs/router"
import { invoke } from "@tauri-apps/api/core"
import { confirm } from "@tauri-apps/plugin-dialog"
import { state } from "~/state"
import { errorMessage } from "~/utils/errorMessage"
import { deleteFilmsByPaths } from "../api"

type Film = { path: string }

const items = (n: number) => `${n} ${n === 1 ? "item" : "items"}`

/**
 * The two ways to get rid of films, shared by the context menu and the keyboard shortcuts.
 * Both ask first, and both return whether anything was removed.
 */
export function useRemoveFilms() {
    const deleteAction = useAction(deleteFilmsByPaths)

    /** Takes the films out of the library. The files stay where they are. */
    async function removeFromDatabase(films: Film[]) {
        if (films.length === 0) return false
        const confirmed = await confirm(`Permanently delete ${films.length} film${films.length != 1 ? "s" : ""} from the database?`, { kind: "warning" })
        if (!confirmed) return false
        try {
            await deleteAction(films.map(film => film.path))
            return true
        } catch {
            // the action has already told the person what went wrong
            return false
        }
    }

    /** Moves the files to the recycle bin, then takes them out of the library. */
    async function moveToTrash(films: Film[]) {
        if (films.length === 0) return false
        try {
            const accepted = await confirm(`Move ${items(films.length)} to the Recycle Bin?`, { title: "Recycle", kind: "warning" })
            if (!accepted) return false
            const paths: string[] = await invoke("recycle", { paths: films.map(film => film.path) })
            if (paths.length != films.length)
                state.status.warn("Some items could not be moved to Recycle Bin")
            // only the files that really are in the bin leave the library
            await deleteAction(paths)
            return true
        } catch (error) {
            state.status.error(errorMessage(error))
            return false
        }
    }

    return { removeFromDatabase, moveToTrash }
}
