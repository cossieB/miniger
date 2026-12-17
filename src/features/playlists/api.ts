import { action, json } from "@solidjs/router"
import * as repo from "~/repositories/playlistRepository"
import { profileQuery } from "~/features/profiles/profileQuery"
import { state } from "~/state"

export const getPlaylists = profileQuery((profileId: number) => repo.findPlaylists(profileId), "playlists")

async function change(work: () => Promise<void>) {
    try {
        await work()
        return json(true, { revalidate: [getPlaylists.key] })
    }
    catch (error) {
        state.status.error(String(error))
        throw json(undefined, { revalidate: [] })
    }
}

export const savePlaylist = action((p: Parameters<typeof repo.savePlaylist>[0]) => change(() => repo.savePlaylist(p)), "savePlaylist")
export const deletePlaylist = action((playlistId: number) => change(() => repo.deletePlaylist(playlistId)), "deletePlaylist")
