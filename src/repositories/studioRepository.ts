import { sql } from "kysely";
import { db } from "~/kysely/database";
import { type Studio } from "~/kysely/schema";

export function allStudios() {
    return db.selectFrom("studio").selectAll().orderBy(sql`LOWER(name)`).execute();
}

/** Studios used by a profile's films, plus studios that no film uses yet (so a new studio doesn't vanish). */
export function studiosInProfile(profileId: number) {
    return db
        .selectFrom("studio")
        .selectAll("studio")
        .where(eb => eb.or([
            eb.exists(
                eb.selectFrom("film")
                    .select("film.filmId")
                    .whereRef("film.studioId", "=", "studio.studioId")
                    .where("film.profileId", "=", profileId)
            ),
            eb.not(eb.exists(
                eb.selectFrom("film")
                    .select("film.filmId")
                    .whereRef("film.studioId", "=", "studio.studioId")
            ))
        ]))
        .orderBy(sql`LOWER(studio.name)`)
        .execute()
}

export function findStudioById(id: number) {
    return db.selectFrom("studio").selectAll().where("studioId", "=", id).executeTakeFirstOrThrow()
}

export function addStudio(s: Omit<Studio, 'studioId'>) {
    return db.insertInto("studio").values(s).returningAll().executeTakeFirstOrThrow()
}

export function editStudio(s: Partial<Omit<Studio, "studioId">>, studioId: number) {
    return db.updateTable("studio").set(s).where("studioId", "=", studioId).returningAll().executeTakeFirstOrThrow()
}

export function deleteStudios(studioIds: number[]) {
    return db.deleteFrom("studio").where("studioId", "in", studioIds).execute()
}