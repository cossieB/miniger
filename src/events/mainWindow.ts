import { getAllWindows } from "@tauri-apps/api/window";
import { BaseDirectory, writeTextFile } from "@tauri-apps/plugin-fs";
import { unwrap } from "solid-js/store";
import { state } from "~/state";
import { revalidate } from "@solidjs/router"
import { loadPlaylist, loadVideos } from "~/features/movies/utils/loadPlaylist";
import { createTempPlaylist } from "~/features/movies/utils/createTempPlaylist";
import { updateMetadata } from "~/features/movies/utils/updateMetadata";
import { getFilmsWithoutMetadata } from "~/repositories/filmsRepository";
import { getFilms } from "~/features/movies";
import { activeView } from "~/layouts/main-window/top-bar/ViewToggle";
import type { SessionJSON } from "~/utils/session";
import type { StatusEvent } from "~/events/types";
import { movieGridSort } from "~/features/movies/contexts/MovieDataContext";
import { actorsSort } from "~/features/actors/sort";
import { loadProgress } from "~/repositories/progressRepository";
import { getSettings } from "~/repositories/settingsRepository";
import { applySettings } from "~/state/preferences";
import { forgetPlaybackMemory, flushPlaybackMemory } from "~/features/media/hooks/usePlaybackMemory";

getAllWindows().then(windows => {
    const mainWindow = windows.find(w => w.label === "main")!

    mainWindow.listen<StatusEvent>("status", e => {
        const { kind, message } = e.payload
        switch (kind) {
            case "progress": return state.status.progress(message)
            case "info": return state.status.info(message)
            case "warning": return state.status.warn(message)
            default: return state.status.error(message)
        }
    })

    // A JS listener on close-requested stops Tauri from closing the window by itself,
    // so destroy() must always run, even if saving the session fails.
    mainWindow.listen("tauri://close-requested", async () => {
        // where a film that is playing has got to
        await flushPlaybackMemory().catch(error => console.error("Could not save the playback position", error))
        try {
            const data: SessionJSON = {
                location: window.location.pathname + window.location.search,
                view: activeView(),
                sort: movieGridSort(),
                actorsSort: actorsSort() as SessionJSON["actorsSort"],
                list: unwrap(state.sidePanel.list).map(file => {
                    const {title, path} = file;
                    return {title, path}
                }),
                sidePanelWidth: unwrap(state.sidePanel.width) / window.innerWidth,
                treeWidth: unwrap(state.tree.width) / window.innerWidth,
                miniplayerHeight: unwrap(state.miniplayer.height) / window.innerHeight,
            };

            await writeTextFile("session.json", JSON.stringify(data), {
                baseDir: BaseDirectory.AppData
            });
        } catch (error) {
            console.error("Could not save the session", error)
        } finally {
            await mainWindow.destroy();
        }
    })

    // the settings window changed something that should apply straight away
    mainWindow.listen("settings-changed", async () => {
        applySettings(await getSettings())
    })

    // the settings window deleted every saved position
    mainWindow.listen("progress-cleared", async () => {
        // first, so a paused film can't write its old position back
        forgetPlaybackMemory()
        await loadProgress()
    })

    mainWindow.listen("update-films", async () => {
        await revalidate(getFilms.key)
        state.status.clear();
    })

    mainWindow.listen("load_playlist", async () => {
        loadPlaylist()
    })
    mainWindow.listen("load_videos", async () => {
        loadVideos()
    })

    mainWindow.listen("play_playlist", async () => {
        await createTempPlaylist(state.sidePanel.list)
    })

    mainWindow.listen("drop_ready", (e) => {
        mainWindow.emitTo("drag-drop", "sidepanel-files", state.sidePanel.list.map(x => ({ title: x.title, path: x.path })))
    })
    mainWindow.listen<typeof state['sidePanel']['list']>("files-dropped", e => {
        state.sidePanel.setFiles(e.payload);
    })

    mainWindow.listen("metadata", async () => {
        const videos = await getFilmsWithoutMetadata()
        updateMetadata(videos)
    })
})

