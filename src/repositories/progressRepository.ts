import { sql } from "kysely"
import { db } from "~/kysely/database"
import { reconcile } from "solid-js/store"
import { setProgressByFilm } from "~/state/progress"

/** Where a film was last stopped, and how long the file was at the time. */
export type Progress = { position: number, duration: number }

export async function getProgress(filmId: number): Promise<Progress | undefined> {
    return db.selectFrom("filmProgress")
        .select(["position", "duration"])
        .where("filmId", "=", filmId)
        .executeTakeFirst()
}

/** Reads every saved position into `progressByFilm`. */
export async function loadProgress() {
    const rows = await db.selectFrom("filmProgress")
        .select(["filmId", "position", "duration"])
        .execute()
    setProgressByFilm(reconcile(Object.fromEntries(
        rows.map(({ filmId, position, duration }) => [filmId, { position, duration }])
    )))
}

/** A profile's films that were stopped part way, the most recently played first. */
export function findInProgress(profileId: number, limit = 20) {
    return db.selectFrom("filmProgress")
        .innerJoin("film", "film.filmId", "filmProgress.filmId")
        .select(["film.filmId", "film.title", "film.path", "filmProgress.position", "filmProgress.duration"])
        .where("film.profileId", "=", profileId)
        .orderBy("filmProgress.updatedAt", "desc")
        .limit(limit)
        .execute()
}

/** One statement and no transaction, because this is written every few seconds while a film plays. */
export async function saveProgress(filmId: number, position: number, duration: number) {
    await db.insertInto("filmProgress")
        .values({ filmId, position, duration })
        .onConflict(oc => oc.column("filmId").doUpdateSet({ position, duration, updatedAt: sql`CURRENT_TIMESTAMP` }))
        .execute()
    setProgressByFilm(filmId, { position, duration })
}

export async function clearProgress(filmIds: number | number[]) {
    const ids = Array.isArray(filmIds) ? filmIds : [filmIds]
    if (ids.length === 0) return
    await db.deleteFrom("filmProgress").where("filmId", "in", ids).execute()
    for (const id of ids) setProgressByFilm(id, undefined)
}

/** Forgets where every film was stopped, in every profile. */
export async function clearAllProgress() {
    await db.deleteFrom("filmProgress").execute()
    setProgressByFilm(reconcile({}))
}
