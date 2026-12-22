import { state, type PlaylistFile } from "~/state"
import type { Settings } from "~/features/settings/schema"
import { createTempPlaylist } from "./createTempPlaylist"

/** What opening a film does, as chosen in the settings. */
export async function openFilm(
    film: PlaylistFile,
    action: Settings["doubleClickAction"],
    navigate: (to: string) => void,
) {
    switch (action) {
        case "miniplayer":
            state.miniplayer.setVideo({ path: film.path, title: film.title, filmId: film.filmId })
            return
        case "external":
            // reports a missing file or a player that won't start itself
            await createTempPlaylist([film])
            return
        default:
            state.sidePanel.setFiles([film])
            navigate("/play?rowId=" + state.sidePanel.list.at(0)?.rowId)
    }
}
