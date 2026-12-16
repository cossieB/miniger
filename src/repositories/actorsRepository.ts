import { sql } from "kysely";
import type { TActor } from "~/datatypes";
import { db } from "~/kysely/database";

export function allActors() {
    return db
        .selectFrom("actor")
        .leftJoin("actorFilm", "actor.actorId", "actorFilm.actorId")
        .selectAll("actor")
        .select(db.fn.count("actorFilm.actorId").as("appearances"))
        .groupBy("actor.actorId")
        .orderBy(sql`LOWER(name)`)
        .execute()
}

/**
 * Actors for one profile's Actors page. Actors are shared between profiles, so this lists the ones
 * that appear in the profile (with appearances counted inside it) plus actors that aren't in any
 * film yet, so that a freshly added actor doesn't vanish.
 */
export function actorsInProfile(profileId: number) {
    return db
        .selectFrom("actor")
        .leftJoin("actorFilm", "actor.actorId", "actorFilm.actorId")
        .leftJoin("film", join => join
            .onRef("film.filmId", "=", "actorFilm.filmId")
            .on("film.profileId", "=", profileId)
        )
        .selectAll("actor")
        .select(db.fn.count("film.filmId").as("appearances"))
        .groupBy("actor.actorId")
        .having(sql<boolean>`COUNT(film.film_id) > 0 OR NOT EXISTS (SELECT 1 FROM actor_film WHERE actor_film.actor_id = actor.actor_id)`)
        .orderBy(sql`LOWER(actor.name)`)
        .execute()
}

export function findById(id: number) {
    return db
        .selectFrom("actor")
        .selectAll()
        .where("actor.actorId", "=", id)
        .executeTakeFirstOrThrow()
}

export function getActorPairings(profileId: number, actorId?: number) {
    let query = db
        .selectFrom("actorFilm as af1")
        .innerJoin("actorFilm as af2", (join) => {
            const baseJoin = join.onRef("af2.filmId", "=", "af1.filmId");
            
            // Apply different join conditions based on whether actorId is provided
            return actorId !== undefined
                ? baseJoin.on("af2.actorId", "!=", actorId)
                : baseJoin.onRef("af2.actorId", ">", "af1.actorId");
        })
        .innerJoin("film", "film.filmId", "af1.filmId")
        .where("film.profileId", "=", profileId)
        .innerJoin("actor as a", "af1.actorId", "a.actorId")
        .innerJoin("actor as b", "af2.actorId", "b.actorId")
        .select([
            "a.name as actorA",
            "a.actorId as actorAid",
            "b.name as actorB",
            "b.actorId as actorBid",
            db.fn.countAll().as("together")
        ])
        .groupBy(["a.actorId", "b.actorId"])
        .orderBy("a.name", "asc")
        .orderBy("b.name", "asc");

    // Conditionally apply the WHERE clause if we are filtering by a specific actor
    if (actorId !== undefined) {
        query = query.where("af1.actorId", "=", actorId);
    }

    return query.execute();
}

export async function createActor(a: Omit<TActor, 'actorId' | 'createdAt'>) {
    return await db.insertInto("actor").values(a).returningAll().executeTakeFirstOrThrow();
}

export function updateActor(a: Partial<Omit<TActor, "actorId">>, actorId: number) {
    return db.updateTable("actor").set(a).where("actor.actorId", "=", actorId).returningAll().executeTakeFirstOrThrow();
}

export function deleteActors(actorIds: number[]) {
    return db.deleteFrom("actor").where("actor.actorId", "in", actorIds).execute()
}