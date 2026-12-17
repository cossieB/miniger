import { db } from "~/kysely/database"
import type { FilmFilters } from "./filmsRepository"

export async function findPlaylists(profileId: number) {
    const rows = await db.selectFrom("autoPlaylist").selectAll()
        .where("profileId", "=", profileId)
        .orderBy("playlistId")
        .execute()
    return rows.map(row => ({ ...row, criteria: JSON.parse(row.criteria) as FilmFilters }))
}

/** Creates the playlist, or updates it when `playlistId` is given */
export async function savePlaylist(p: { playlistId?: number, profileId: number, name: string, criteria: FilmFilters }) {
    const values = { name: p.name, criteria: JSON.stringify(p.criteria) }
    if (p.playlistId === undefined)
        await db.insertInto("autoPlaylist").values({ ...values, profileId: p.profileId }).execute()
    else
        await db.updateTable("autoPlaylist").set(values).where("playlistId", "=", p.playlistId).execute()
}

export async function deletePlaylist(playlistId: number) {
    await db.deleteFrom("autoPlaylist").where("playlistId", "=", playlistId).execute()
}
