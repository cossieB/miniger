import { sql } from "kysely"
import { db } from "~/kysely/database"
import type { TMDBActor, TMDBCredits, TMDBMovie, TMDBTv } from "./api"

/** What TMDB says about a film or series, in the shape the database wants. */
export type FilmMatch = {
    tmdbId: number
    title: string
    releaseDate?: string
    posterPath?: string
    genres: string[]
}

export function toFilmMatch(detail: TMDBMovie | TMDBTv): FilmMatch {
    const movie = "title" in detail
    return {
        tmdbId: detail.id,
        title: movie ? detail.title : detail.name,
        releaseDate: movie ? detail.release_date : detail.first_air_date,
        posterPath: detail.poster_path,
        genres: detail.genres.map(genre => genre.name),
    }
}

/**
 * Saves a TMDB match on a film, all or nothing.
 *
 * With `overwrite`, what TMDB has replaces what the film has: its title, release date, TMDB id,
 * cast and tags. Something TMDB has nothing for (no release date, no cast, no genres) leaves what
 * the film has alone.
 *
 * Without it only what is empty is filled in. The title is not empty, but it is only the name of
 * the file until the film has been linked to TMDB, so it is replaced the first time. A cast or a
 * set of tags that the film already has is kept as it is.
 *
 * Images are not touched here: they come from the network, which has no place in a transaction.
 * Returns the cast that was saved, whose photos are still to be fetched.
 */
export async function saveFilmMatch(filmId: number, match: FilmMatch, credits: TMDBCredits, overwrite: boolean) {
    return db.transaction().execute(async tx => {
        const film = await tx.selectFrom("film")
            .select(["tmdbId", "releaseDate"])
            .where("filmId", "=", filmId)
            .executeTakeFirstOrThrow()

        // undefined leaves a column as it is
        const changes = overwrite
            ? { title: match.title, tmdbId: match.tmdbId, releaseDate: match.releaseDate }
            : {
                title: film.tmdbId === null ? match.title : undefined,
                tmdbId: film.tmdbId === null ? match.tmdbId : undefined,
                releaseDate: film.releaseDate ? undefined : match.releaseDate,
            }
        if (Object.values(changes).some(value => value !== undefined))
            await tx.updateTable("film").set(changes).where("filmId", "=", filmId).execute()

        const hasCast = !overwrite && !!await tx.selectFrom("actorFilm").select("actorId").where("filmId", "=", filmId).executeTakeFirst()
        let actors: { actorId: number, tmdbId: number | null }[] = []
        if (credits.length > 0 && !hasCast) {
            if (overwrite)
                await tx.deleteFrom("actorFilm").where("filmId", "=", filmId).execute()
            actors = await tx.insertInto("actor")
                .values(credits.map(credit => ({
                    name: credit.name,
                    tmdbId: credit.id,
                    gender: credit.gender === 1 ? "F" : credit.gender === 2 ? "M" : undefined,
                })))
                .onConflict(oc => oc.column("tmdbId").doUpdateSet(overwrite
                    // an actor that is already known: TMDB's name, and its gender if it has one
                    ? { name: sql`excluded.name`, gender: sql`coalesce(excluded.gender, actor.gender)` }
                    : { gender: sql`coalesce(actor.gender, excluded.gender)` }))
                .returning(["actorId", "tmdbId"])
                .execute()
            await tx.insertInto("actorFilm")
                .values(actors.map(actor => ({ actorId: actor.actorId, filmId })))
                .onConflict(oc => oc.doNothing())
                .execute()
        }

        const hasTags = !overwrite && !!await tx.selectFrom("filmTag").select("tag").where("filmId", "=", filmId).executeTakeFirst()
        if (match.genres.length > 0 && !hasTags) {
            if (overwrite)
                await tx.deleteFrom("filmTag").where("filmId", "=", filmId).execute()
            await tx.insertInto("filmTag")
                .values(match.genres.map(tag => ({ filmId, tag })))
                .onConflict(oc => oc.doNothing())
                .execute()
        }

        return { actors }
    })
}

/**
 * Saves a TMDB match on an actor. With `overwrite` TMDB's name, gender, birthday and id replace
 * the actor's. Without it only what is empty is filled in; the name counts as empty until the
 * actor has been linked to TMDB, since until then it is just what was typed in.
 */
export async function saveActorMatch(actorId: number, detail: TMDBActor, overwrite: boolean) {
    const actor = await db.selectFrom("actor")
        .select(["gender", "dob", "tmdbId"])
        .where("actorId", "=", actorId)
        .executeTakeFirstOrThrow()
    const gender = detail.gender === 1 ? "F" : detail.gender === 2 ? "M" : undefined

    const changes = overwrite
        ? { name: detail.name, gender, dob: detail.birthday, tmdbId: detail.id }
        : {
            name: actor.tmdbId === null ? detail.name : undefined,
            gender: actor.gender ? undefined : gender,
            dob: actor.dob ? undefined : detail.birthday,
            tmdbId: actor.tmdbId === null ? detail.id : undefined,
        }
    if (Object.values(changes).some(value => value !== undefined))
        await db.updateTable("actor").set(changes).where("actorId", "=", actorId).execute()
}
