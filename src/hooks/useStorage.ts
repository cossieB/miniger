import { useNavigate } from "@solidjs/router"
import { readTextFile, BaseDirectory } from "@tauri-apps/plugin-fs"
import { createResource } from "solid-js"
import { SessionSchema } from "~/utils/session"
import { useAddFiles } from "~/features/movies/hooks/useAddFiles"
import { readWatchedFolders } from "~/features/movies/utils/readDirectories"
import { setActiveView } from "~/layouts/main-window/top-bar/ViewToggle"
import type { WatchJSON } from "~/layouts/secondary-windows/Settings"
import { sleep } from "~/lib/sleep"
import { BOTTOM_BAR_HEIGHT, TOP_BAR_HEIGHT } from "~/constants"
import { getSettings } from "~/repositories/settingsRepository"
import { applySettings, preferences } from "~/state/preferences"
import { errorMessage } from "~/utils/errorMessage"
import { initBackup } from "~/repositories/backupDb"
import { state } from "~/state"
import { setMovieGridSort } from "~/features/movies/contexts/MovieDataContext"
import { loadProfiles } from "~/features/profiles/api"
import { setActorsSort } from "~/features/actors/sort"

export async function readSession() {
    const navigate = useNavigate()
    let redirect = "/"
    // the library queries need to know the active profile before the first page loads
    await loadProfiles().catch(error => {
        console.error(error)
        state.status.error("Couldn't load profiles: " + String(error))
    })
    applySettings(await getSettings())
    // a failed backup must not stop the session from being restored
    const backup = initBackup(preferences).catch(error => console.error("Backup failed", error))
    try {
        const content = await readTextFile("session.json", {
            baseDir: BaseDirectory.AppData
        })

        const session = SessionSchema.parse(JSON.parse(content))
        // the sizes of the panels always come back...
        session.treeWidth && state.tree.setWidth(session.treeWidth * window.innerWidth)
        session.sidePanelWidth && state.sidePanel.setWidth(session.sidePanelWidth * window.innerWidth)
        if (session.miniplayerHeight) {
            const tallest = window.innerHeight - TOP_BAR_HEIGHT - BOTTOM_BAR_HEIGHT - 50
            state.miniplayer.setHeight(Math.max(50, Math.min(session.miniplayerHeight * window.innerHeight, tallest)))
        }
        // ...what was open is only reopened when the settings say so
        if (preferences.restoreSession) {
            redirect = session.location
            setMovieGridSort(session.sort)
            setActorsSort(session.actorsSort)
            setActiveView(session.view)
            state.sidePanel.setFiles(session.list)
        }
    } catch (error) { }

    finally {
        await backup
        navigate(redirect)
    }
}

async function readWatchJson() {
    await sleep(1000)
    try {
        const content = await readTextFile("watch.json", {
            baseDir: BaseDirectory.AppData
        })
        const data = JSON.parse(content) as WatchJSON[];
        const folders = data.filter(val => val.scanOnStart)
        if (folders.length == 0) return;
        return await readWatchedFolders(folders)
    } catch (error) {
        console.error(error);
        state.status.error(errorMessage(error))
    }
}

export function useWatchJson() {
    const action = useAddFiles()
    createResource(async () => {
        try {
            const files = await readWatchJson()
            if (!files?.length) return
            state.status.progress("Reading files....")
            // on failure the status already holds the reason, so don't wipe it
            if (await action(files)) state.status.clear()
        } catch (error) {
            state.status.error(errorMessage(error))
        }
    })
}