import { convertFileSrc } from "@tauri-apps/api/core";
import { createPlaybackMemory } from "~/features/media/hooks/usePlaybackMemory";
import { state } from "../state";
import styles from "./Miniplayer.module.css"

export function Miniplayer() {
    const src = () => convertFileSrc(state.miniplayer.video?.path ?? "");
    // carries a film on from where it was stopped
    const memory = createPlaybackMemory(() => state.miniplayer.video?.filmId)
    // it starts by itself, but only once for each video: not again after the person seeks
    let started = false
    return (
        <div
            class={`${styles.miniplayer} dark-stage`}
            style={{ height: (state.miniplayer.height) + "px" }}
        >
            <button class="absolute z-50" onclick={() => state.miniplayer.setVideo(null)}>X</button>
            <video
                class="fillUp"
                src={src()}
                controls
                onloadstart={() => started = false}
                oncanplay={async e => {
                    const video = e.currentTarget
                    // goes to where the film was stopped, if it was, before it starts
                    await memory.onCanPlay(video)
                    if (started) return
                    started = true
                    video.play().catch(() => { })
                }}
                onplay={e => e.currentTarget.volume = 0}
                ontimeupdate={e => memory.onTimeUpdate(e.currentTarget)}
                onpause={e => memory.onPause(e.currentTarget)}
                onplaying={memory.onPlaying}
                onended={memory.onEnded}
            ></video>
        </div>
    )
}
