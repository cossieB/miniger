import { getCurrentWindow } from "@tauri-apps/api/window";
import styles from "./Windows.module.css"
import { onMount, Show } from "solid-js";
import { createStore } from "solid-js/store";
import { invoke } from "@tauri-apps/api/core";
import type { StatusEvent } from "~/events/types";

export function DownloadFfmpeg() {
    const window = getCurrentWindow();
    const [state, setState] = createStore({
        downloaded: 0,
        total: 0,
        message: "",
        ffprobe: "",
        ffmpeg: "",
        isDownloading: false
    })
    const percentage = () => {
        if (state.total === 0) return 0
        return Math.min(state.downloaded / state.total * 100, 100)
    }

    onMount(async () => {
        // awaited so both listeners exist before the download starts and no event is missed;
        // Tauri removes them when the window is destroyed
        await window.listen<typeof state>("ffmpeg_progress", e => {
            setState(e.payload)
        })
        await window.listen<StatusEvent>("status", e => {
            setState('message', e.payload.message)
        })
        invoke<typeof state>("ffmpeg_details").then(res => setState(res)).catch(console.error)
        try {
            await invoke("download_ffmpeg_if_missing")
        } catch (error: any) {
            setState('message', error.message)
        }
    })
    return (
        <div class={styles.dl} oncontextmenu={e => e.preventDefault()}>
            <Show when={state.ffmpeg || state.ffprobe}>
                <h2>Versions</h2>
            </Show>
            <Show when={state.ffmpeg}>
                <div>FFMpeg: {state.ffmpeg}</div>
            </Show>
            <Show when={state.ffprobe} >
                <div>FFProbe: {state.ffprobe}</div>
            </Show>
            <Show when={state.isDownloading}>
                <h2>Downloading FFMPEG</h2>
                <div role="progressbar" style={{ "--percentage": `${percentage()}%` }} />
                <aside>
                    <span> {state.downloaded} </span>
                    <span> / </span>
                    <span> {state.total} </span>
                </aside>
                <p> {state.message} </p>
            </Show>
        </div>
    )
}