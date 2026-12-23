import { sql, type RawBuilder, type SqlBool } from "kysely";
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
        "film.rating",
        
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
    /** Whether a film must meet all of the criteria below (default) or any one of them */
    match?: "all" | "any"
    /** Whether a film needs all of the selected tags (default) or any one of them */
    tagMatch?: "all" | "any"
    actorIds?: number[]
    tags?: string[]
    studioId?: number | null
    afterDate?: string | null
    beforeDate?: string | null
    addedAfter?: string
    addedBefore?: string
    addedWithinDays?: number
    minRating?: number
    maxRating?: number
    /** minutes */
    minDuration?: number
    maxDuration?: number
    /** megabytes */
    minSize?: number
    maxSize?: number
    resolution?: "720" | "1080" | "2160"
    videoCodec?: string
    audioCodec?: string
    /** file extension without the dot */
    extension?: string
}

const RESOLUTIONS = { "720": [1280, 720], "1080": [1920, 1080], "2160": [3840, 2160] } as const

/** One SQL condition per criterion that is set. A from/to pair counts as a single criterion. */
function conditions(f: FilmFilters) {
    const list: RawBuilder<SqlBool>[] = []
    const range = (column: RawBuilder<unknown>, min: unknown, max: unknown) => {
        const parts: RawBuilder<SqlBool>[] = []
        if (min !== undefined && min !== null && min !== "") parts.push(sql<SqlBool>`${column} >= ${min}`)
        if (max !== undefined && max !== null && max !== "") parts.push(sql<SqlBool>`${column} <= ${max}`)
        if (parts.length) list.push(sql<SqlBool>`(${sql.join(parts, sql` AND `)})`)
    }
    const stream = (where: RawBuilder<unknown>) => sql<SqlBool>`EXISTS (
        SELECT 1 FROM json_each(film.metadata, '$.streams') AS s WHERE ${where})`

    if (f.actorIds?.length) list.push(sql<SqlBool>`(
        SELECT COUNT(*) FROM actor_film WHERE actor_film.film_id = film.film_id
        AND actor_film.actor_id IN (${sql.join(f.actorIds)})) = ${f.actorIds.length}`)
    if (f.tags?.length) list.push(sql<SqlBool>`(
        SELECT COUNT(*) FROM film_tag WHERE film_tag.film_id = film.film_id
        AND film_tag.tag IN (${sql.join(f.tags)})) >= ${f.tagMatch === "any" ? 1 : f.tags.length}`)
    if (f.studioId) list.push(sql<SqlBool>`film.studio_id IS ${f.studioId}`)

    range(sql`film.release_date`, f.afterDate, f.beforeDate)
    // date_added is stored as a UTC timestamp; the dates picked by the user are local days
    range(sql`date(film.date_added, 'localtime')`, f.addedAfter, f.addedBefore)
    if (f.addedWithinDays) list.push(sql<SqlBool>`film.date_added >= datetime('now', ${`-${f.addedWithinDays} days`})`)
    range(sql`film.rating`, f.minRating, f.maxRating)
    range(sql`json_extract(film.metadata, '$.format.duration') / 60.0`, f.minDuration, f.maxDuration)
    range(sql`json_extract(film.metadata, '$.format.size') / 1000000.0`, f.minSize, f.maxSize)

    if (f.resolution) {
        // either dimension qualifies, so widescreen crops (1920x800) still count as 1080p
        const [width, height] = RESOLUTIONS[f.resolution]
        list.push(stream(sql`json_extract(s.value, '$.codec_type') = 'video'
            AND (json_extract(s.value, '$.width') >= ${width} OR json_extract(s.value, '$.height') >= ${height})`))
    }
    for (const [type, codec] of [["video", f.videoCodec], ["audio", f.audioCodec]]) {
        if (codec) list.push(stream(sql`json_extract(s.value, '$.codec_type') = ${type}
            AND lower(json_extract(s.value, '$.codec_name')) = ${codec.toLowerCase()}`))
    }
    const ext = f.extension?.replace(/^\./, "").toLowerCase()
    if (ext) list.push(sql<SqlBool>`substr(lower(film.path), ${-(ext.length + 1)}) = ${"." + ext}`)

    return list
}

export function findFilms(filters: FilmFilters = {}) {
    const list = conditions(filters)
    return filmsQuery
        .$if(filters.profileId !== undefined, qb => qb.where("film.profileId", "=", filters.profileId!))
        .$if(list.length > 0, qb => qb.where(eb => filters.match === "any" ? eb.or(list) : eb.and(list)))
        .execute()
}

/** Just what the home page needs of each of a profile's films. */
export function filmSummaries(profileId: number) {
    return db.selectFrom("film")
        .select(["filmId", "title", "path", "releaseDate"])
        .where("profileId", "=", profileId)
        .execute()
}

export async function setRatingByPaths(paths: string[], rating: number | null) {
    for (let i = 0; i < paths.length; i += 500) {
        await db.updateTable("film").set({ rating }).where("path", "in", paths.slice(i, i + 500)).execute()
    }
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

export async function filmIdsByPaths(paths: string[]) {
    const ids: number[] = []
    for (let i = 0; i < paths.length; i += 500) {
        const rows = await db.selectFrom("film").select("filmId").where("path", "in", paths.slice(i, i + 500)).execute()
        ids.push(...rows.map(r => r.filmId))
    }
    return ids
}

export async function filmIdsByProfile(profileId: number) {
    const rows = await db.selectFrom("film").select("filmId").where("profileId", "=", profileId).execute()
    return rows.map(r => r.filmId)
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