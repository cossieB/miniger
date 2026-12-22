import { sql } from "kysely"
import { db } from "~/kysely/database"

/** Where a film was last stopped, and how long the file was at the time. */
export type Progress = { position: number, duration: number }

export async function getProgress(filmId: number): Promise<Progress | undefined> {
    return db.selectFrom("filmProgress")
        .select(["position", "duration"])
        .where("filmId", "=", filmId)
        .executeTakeFirst()
}

/** One statement and no transaction, because this is written every few seconds while a film plays. */
export async function saveProgress(filmId: number, position: number, duration: number) {
    await db.insertInto("filmProgress")
        .values({ filmId, position, duration })
        .onConflict(oc => oc.column("filmId").doUpdateSet({ position, duration, updatedAt: sql`CURRENT_TIMESTAMP` }))
        .execute()
}

export async function clearProgress(filmIds: number | number[]) {
    const ids = Array.isArray(filmIds) ? filmIds : [filmIds]
    if (ids.length === 0) return
    await db.deleteFrom("filmProgress").where("filmId", "in", ids).execute()
}
