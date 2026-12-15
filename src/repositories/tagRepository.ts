import { db } from "~/kysely/database"

/** Tags used by films of one profile, with how many of that profile's films carry each. */
export function allTags(profileId: number) {
    return db
        .selectFrom("filmTag")
        .innerJoin("film", "film.filmId", "filmTag.filmId")
        .where("film.profileId", "=", profileId)
        .select([
            "filmTag.tag",
            db.fn.countAll<number>().as("films")
        ])
        .groupBy("filmTag.tag")
        .orderBy("filmTag.tag", "asc")
        .execute()
}
