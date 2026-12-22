import { createEffect, onCleanup } from "solid-js";
import { useControls } from "../hooks/useControls";
import { on } from "solid-js";
import { state } from "~/state";
import { createPlaybackMemory } from "../hooks/usePlaybackMemory";

type P = {
    ref: HTMLVideoElement;
    src: string;
    setTime: (time: number) => void;
    setIsPlaying: (isPlaying: boolean) => void;
    isPlaying: boolean;
};


export function CustomVideo(props: P) {
    let t: number
    
    const {playNext, currentVideo} = useControls();
    // carries a film on from where it was stopped
    const memory = createPlaybackMemory(() => currentVideo()?.filmId)
    
    onCleanup(() => {
        clearTimeout(t);
    })
    createEffect(on(currentVideo, () => {
        clearTimeout(t)
    }))

    return (
        <video
            class="w-full h-full object-contain"
            ref={props.ref}
            src={props.src}
            ontimeupdate={e => {
                props.setTime(e.currentTarget.currentTime / e.currentTarget.duration * 100);
                memory.onTimeUpdate(e.currentTarget)
            }}
            oncanplay={async (e) => {
                const video = e.currentTarget
                // goes to where the film was stopped, if it was, before it starts
                await memory.onCanPlay(video)
                if (!video.ended) {
                    video.play();
                }
            }}
            onended={(e) => {
                memory.onEnded()
                props.setIsPlaying(false);
                e.currentTarget.pause();
            }}
            onplaying={() => {
                memory.onPlaying()
                props.setIsPlaying(true)
            }}
            onpause={(e) => {
                memory.onPause(e.currentTarget)
                props.setIsPlaying(false);
            }}
            onclick={(e) => {
                if (props.isPlaying) {
                    e.currentTarget.pause();
                }
                else
                    e.currentTarget.play();
            }}
            onerror={() => {
                const rowId = currentVideo()?.rowId
                rowId && state.sidePanel.markDirty(rowId)
                t = setTimeout(playNext, 500)
            }}
            onkeyup={e => {
                if (e.key === "F11") {
                    props.ref.requestFullscreen()
                }
            }}
            ondblclick={e => {
                e.currentTarget.requestFullscreen()
            }}
        >
        </video>
    );
}

