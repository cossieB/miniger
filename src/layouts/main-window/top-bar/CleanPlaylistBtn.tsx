import { commands } from "~/bindings";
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
                    const filtered = await commands.cleanupPlaylist(state.sidePanel.list);
                    state.sidePanel.setFiles(filtered.map(file => ({ ...file, cantPlay: file.cantPlay ?? false })));
                } catch (error) {
                    state.status.error(errorMessage(error))
                }
            }}
        >
            <BrushCleaningIcon
                classList={{ 'fill-zinc-500': state.sidePanel.list.length == 0 }}
            />
        </button>
    )


}
