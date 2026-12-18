import { appDataDir, join } from "@tauri-apps/api/path";
import { remove } from "@tauri-apps/plugin-fs";
import { ImgSubfolder } from "~/types";

/**
 * Deletes `<appData>/images/<folder>/<id>.webp` for each id. A file that doesn't exist is fine,
 * and a failure never throws: a leftover image is harmless compared to a failed delete.
 *
 * Ids are SQLite rowids, which can be handed out again after a delete, so a leftover image
 * would show up on whichever new row gets the same id.
 */
export async function deleteImages(folder: ImgSubfolder, ids: number[]) {
    if (ids.length === 0) return
    const base = await appDataDir()
    await Promise.all(ids.map(async id => {
        try {
            await remove(await join(base, "images", folder, `${id}.webp`))
        }
        catch {
            // most likely there was no image to begin with
        }
    }))
}

/** A movie has a generated thumbnail and a TMDB poster. */
export async function deleteFilmImages(filmIds: number[]) {
    await Promise.all([
        deleteImages(ImgSubfolder.Thumbs, filmIds),
        deleteImages(ImgSubfolder.Posters, filmIds),
    ])
}
