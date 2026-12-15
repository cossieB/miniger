import { sql } from "kysely";
import type { TFilm } from "~/datatypes";
import { db } from "~/kysely/database";

export type DetailedDbFilm = Awaited<ReturnType<typeof findFilms>>[0]

export const filmsQuery = db
    .selectFrom("film")
    .leftJoin("studio", "film.studioId", "studio.studioId")
    .select((eb) => [
        // Base
        "film.filmId",
        "film.title",
        "film.path",
        "film.releaseDate",
        "film.dateAdded",
        "studio.name as studioName",
        "film.studioId",
        "film.metadata",
        "film.tmdbId",
        "film.profileId",
        
        // Tags
        eb.selectFrom("filmTag")
            .select(sql<string>`COALESCE(JSON_GROUP_ARRAY(tag), '[]')`.as("tags"))
            .whereRef("filmTag.filmId", "=", "film.filmId")
            .as("tags"),

        // Actors
        eb.selectFrom("actorFilm")
            .innerJoin("actor", "actorFilm.actorId", "actor.actorId")
            .select(
                sql<string>`COALESCE(JSON_GROUP_ARRAY(JSON_OBJECT(
                    'actorId', actor.actor_id, 
                    'name', name, 
                    'image', image, 
                    'dob', dob, 
                    'nationality', nationality, 
                    'gender', gender
                ) ORDER BY name), '[]')`.as("actors")
            )
            .whereRef("actorFilm.filmId", "=", "film.filmId")
            .as("actors")
    ])
    .orderBy(sql`LOWER(film.title)`);

export type FilmFilters = {
    /** Only films belonging to this profile. Not part of the search URL. */
    profileId?: number
    actorIds?: number[]
    tags?: string[]
    studioId?: number | null
    afterDate?: string | null;
    beforeDate?: string | null;    
}

export function findFilms(filters: FilmFilters = {}) {
    return filmsQuery
        .$if(filters.profileId !== undefined, qb => qb.where("film.profileId", "=", filters.profileId!))
        .$if(!!filters.afterDate, qb => qb.where("film.releaseDate", ">=", filters.afterDate!))
        .$if(!!filters.beforeDate, qb => qb.where("film.releaseDate", "<=", filters.beforeDate!))
        .$if(!!filters.studioId, (qb) => qb.where("film.studioId", "=", filters.studioId!))

        .$if(!!filters.tags?.length, (qb) =>
            qb.where(
                "film.filmId",
                "in",
                db.selectFrom("filmTag")
                    .select("filmTag.filmId")
                    .where("filmTag.tag", "in", filters.tags!)
                    .groupBy("filmTag.filmId")
                    .having(sql`COUNT(DISTINCT tag)`, "=", filters.tags!.length)
            )
        )
        .$if(!!filters.actorIds?.length, (qb) =>
            qb.where(
                "film.filmId",
                "in",
                db.selectFrom("actorFilm")
                    .select("actorFilm.filmId")
                    .where("actorFilm.actorId", "in", filters.actorIds!)
                    .groupBy("actorFilm.filmId")
                    .having(sql`COUNT(DISTINCT actor_id)`, "=", filters.actorIds!.length)
            )
        )
        .execute()
}

export async function filmsByPath(path: string) {
    return filmsQuery.where("film.path", "=", path).executeTakeFirst()
}

export async function findById(id: number) {
    return filmsQuery.where("film.filmId", "=", id).executeTakeFirstOrThrow()
}

export function moviesByCostars(actorAId: number, actorBId: number, profileId?: number) {
    const filter = db
        .selectFrom("actorFilm as af1")
        .innerJoin("actorFilm as af2", "af1.filmId", "af2.filmId")
        .select("af1.filmId")
        .where("af1.actorId", "=", actorAId)
        .where("af2.actorId", "=", actorBId)

    return filmsQuery
        .where("film.filmId", "in", filter)
        .$if(profileId !== undefined, qb => qb.where("film.profileId", "=", profileId!))
        .execute()
}

export type UpdateFilmInput = Partial<Omit<TFilm, "filmId">> & {
    actorIds?: number[]
    tags?: string[]
}

export function updateFilm(filmId: number, f: UpdateFilmInput ) {
    const { actorIds, tags, ...filmColumns } = f

    return db.transaction().execute(async (tx) => {
        if (Object.keys(filmColumns).length > 0) {
            await tx.updateTable("film")
                .set(filmColumns)
                .where("film.filmId", "=", filmId)
                .execute()
        }

        if (actorIds !== undefined) {
            await tx.deleteFrom("actorFilm")
                .where("actorFilm.filmId", "=", filmId)
                .execute()

            if (actorIds.length > 0) {
                await tx.insertInto("actorFilm")
                    .values(actorIds.map((actorId) => ({ actorId, filmId })))
                    .execute()
            }
        }

        if (tags !== undefined) {
            await tx.deleteFrom("filmTag")
                .where("filmTag.filmId", "=", filmId)
                .execute()

            if (tags.length > 0) {
                await tx.insertInto("filmTag")
                    .values(tags.map((tag) => ({ tag, filmId })))
                    .execute()
            }
        }

        return tx.selectFrom("film")
            .selectAll()
            .where("film.filmId", "=", filmId)
            .executeTakeFirstOrThrow()
    })
}

export type NewFilm = { title: string, path: string, profileId?: number }

/**
 * Inserts films that aren't in the database yet and returns only the newly inserted rows.
 * A film without a valid `profileId` goes into `fallbackProfileId`.
 * A path is unique across all profiles, so a file already in another profile is skipped.
 */
export async function addFilms(files: NewFilm[], fallbackProfileId: number) {
    if (files.length === 0) return []
    const valid = new Set(
        (await db.selectFrom("profile").select("profileId").execute()).map(p => p.profileId)
    )
    const rows = files.map(f => ({
        title: f.title,
        path: f.path,
        profileId: f.profileId !== undefined && valid.has(f.profileId) ? f.profileId : fallbackProfileId
    }))
    return db.insertInto("film").values(rows).onConflict(oc => oc.column("path").doNothing()).returningAll().execute()
}

/** How many of these files are already stored under a *different* profile than the one they were added to. */
export async function countInOtherProfiles(files: { path: string, profileId: number }[]) {
    const wanted = new Map(files.map(f => [f.path, f.profileId]))
    const paths = [...wanted.keys()]
    let count = 0
    for (let i = 0; i < paths.length; i += 500) {
        const existing = await db
            .selectFrom("film")
            .select(["path", "profileId"])
            .where("path", "in", paths.slice(i, i + 500))
            .execute()
        count += existing.filter(f => f.profileId !== wanted.get(f.path)).length
    }
    return count
}

export function moveToProfile(filmIds: number[], profileId: number) {
    return db.transaction().execute(async tx => {
        for (let i = 0; i < filmIds.length; i += 500) {
            await tx.updateTable("film")
                .set({ profileId })
                .where("filmId", "in", filmIds.slice(i, i + 500))
                .execute()
        }
    })
}

export function deleteByPaths(paths: string[]) {
    return db.deleteFrom("film").where("path", "in", paths).execute()
}
export function deleteByIds(filmIds: number[]) {
    return db.deleteFrom("film").where("filmId", "in", filmIds).execute()
}

export function getFilmsWithoutMetadata() {
    return db.selectFrom("film").select(["filmId", "path"]).where("metadata", "is", null).execute()
}