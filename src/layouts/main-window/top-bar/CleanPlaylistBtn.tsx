import { invoke } from "@tauri-apps/api/core";
import { BrushCleaningIcon } from "lucide-solid";
import { state } from "~/state";
import { errorMessage } from "~/utils/errorMessage";

export function CleanPlaylistBtn() {
    return (
        <button
            title="Remove Duplicate And Inaccessible Files"
            onclick={async () => {
                if (state.sidePanel.list.length === 0) return
                try {
                    const filtered: any = await invoke('cleanup_playlist', { playlist: state.sidePanel.list });
                    state.sidePanel.setFiles(filtered);
                } catch (error) {
                    state.status.setStatus(errorMessage(error), true)
                }
            }}
        >
            <BrushCleaningIcon
                classList={{ 'fill-zinc-500': state.sidePanel.list.length == 0 }}
            />
        </button>
    )


}
