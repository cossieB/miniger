import { action, json, query, revalidate } from "@solidjs/router"
import { commands } from "~/bindings"
import { getId } from "~/utils/getIdFromParam"
import * as filmRepo from "~/repositories/filmsRepository"
import { state } from "~/state"
import { profileQuery } from "~/features/profiles/profileQuery"
import { getTags } from "~/features/tags/api"
import { getActors } from "~/features/actors/api"
import { getStudios } from "~/features/studios/api"
import { getProfiles } from "~/features/profiles/api"
import { deleteFilmImages } from "~/utils/deleteImages"

export const getFilms = profileQuery(async (profileId: number, filters: filmRepo.FilmFilters = {}) => {
    return await filmRepo.findFilms({ ...filters, profileId })
}, 'films')

// revalidating a key also revalidates every key that starts with it, so whatever
// refreshes `films` refreshes this too: keep the prefix if it is renamed
export const getFilmSummaries = profileQuery(async (profileId: number) => {
    return await filmRepo.filmSummaries(profileId)
}, 'films-summary')

export const getFilm = query(async (filmId: number) => {
    return await filmRepo.findById(filmId)
}, "film")

export const getFilmByPath = query(async (path: string) => {
    // null (not undefined) means "looked it up, it isn't in the database"
    return (await filmRepo.filmsByPath(path)) ?? null
}, 'filmByPath')

export const getInaccessible = profileQuery(async (profileId: number) => {
    const films = await filmRepo.findFilms({ profileId })
    // the backend only needs these three fields; the rows also carry tags, actors and metadata JSON
    const playlist = films.map(({ filmId, title, path }) => ({ filmId, title, path }))
    return await commands.getInaccessible(playlist)
}, 'inaccessible')

/** What the backend found when it compared what the films' thumbnails look like. */
export type DuplicateScan = {
    /** Sets of films whose thumbnails look alike, biggest set first */
    groups: { filmId: number, fileBytes: number | null }[][]
    /** How many thumbnails were compared with each other */
    compared: number
    /** Films without a thumbnail yet: they can't be compared until one is generated */
    missing: number[]
    /** Thumbnail files that exist but could not be decoded */
    unreadable: number
    /** Films whose thumbnail is a blank frame, which says nothing about the movie */
    blank: number
}

/**
 * Looks for films that are probably the same movie, by comparing what their thumbnails look like.
 * `threshold` is how different two thumbnails may be and still match: 0 is near-identical, 10 is loose.
 */
export async function findDuplicateMovies(threshold: number) {
    const films = await getFilms()
    // the backend only needs the id (to find the thumbnail) and the path (for the file size)
    const candidates = films.map(({ filmId, path }) => ({ filmId, path }))
    return await commands.findDuplicateMovies(candidates, threshold)
}

export const getMoviesByCostars = profileQuery(async (profileId: number, actorA: string, actorB: string) => {
    const actorAId = getId(actorA, "/costars")
    const actorBId = getId(actorB, "/costars")
    return filmRepo.moviesByCostars(actorAId, actorBId, profileId);
}, "costarMovies")

export const rateFilms = action(async (paths: string[], rating: number | null) => {
    try {
        await filmRepo.setRatingByPaths(paths, rating)
        return json(undefined, { revalidate: [getFilms.key, getFilm.key, getFilmByPath.key] })
    }
    catch (error) {
        state.status.error(String(error))
        throw json(undefined, { revalidate: [] });
    }
})

export function refetchFilms() {
    return revalidate(getFilms.key)
}

export const editFilm = action(async (f: filmRepo.UpdateFilmInput & { filmId: number }, revalidate: string[] = [getFilm.keyFor(f.filmId), getFilms.key] ) => {
    const { filmId, ...rest } = f
    try {
        const film = await filmRepo.updateFilm(filmId, rest)
        return json(film, { revalidate })
    }
    catch (error) {
        state.status.error(String(error))
    }
})

/**
 * Adds files to the library. A file without a `profileId` goes into the active profile.
 * Files that are already in the database are left alone (a file can only live in one profile).
 */
export const addFilesToDatabase = action(async (files: filmRepo.NewFilm[], revalidate: string[] = [getFilms.key, getProfiles.key]) => {
    try {
        const fallback = state.profile.activeId
        const res = await filmRepo.addFilms(files, fallback)
        if (res.length < files.length) {
            const added = new Set(res.map(f => f.path))
            const skipped = files
                .filter(f => !added.has(f.path))
                .map(f => ({ path: f.path, profileId: f.profileId ?? fallback }))
            const elsewhere = await filmRepo.countInOtherProfiles(skipped)
            if (elsewhere > 0)
                state.status.warn(`${elsewhere} file${elsewhere == 1 ? "" : "s"} skipped: already in another profile`)
        }
        return json(res, { revalidate })
    }
    catch (error) {
        console.log(error);
        state.status.error(String(error))
        throw json(undefined, { revalidate: [] });
    }
})

export const deleteFilmsByPaths = action(async (selection: { path: string }[] | string[], revalidate: string[] = [getFilms.key, getProfiles.key]) => {
    try {
        const array = selection.map(elem => typeof elem == 'string' ? elem : elem.path)
        const filmIds = await filmRepo.filmIdsByPaths(array)
        await filmRepo.deleteByPaths(array)
        await deleteFilmImages(filmIds)
        return json(undefined, { revalidate });
    }
    catch (error) {
        console.error(error);
        state.status.error(String(error))
        throw json(undefined, { revalidate: [] });
    }
})

export const deleteFilmsByIds = action(async (filmIds: number[], revalidate: string[] = [getFilms.key, getProfiles.key]) => {
    try {
        await filmRepo.deleteByIds(filmIds)
        await deleteFilmImages(filmIds)
        return json(undefined, { revalidate })
    } 
    catch (error) {
        console.error(error);
        state.status.error(String(error))
        throw json(undefined, { revalidate: [] });
    }
})

export const moveFilmsToProfile = action(async (filmIds: number[], profileId: number) => {
    try {
        await filmRepo.moveToProfile(filmIds, profileId)
        // what a profile contains decides which tags, actors and studios it shows
        return json(undefined, {
            revalidate: [getFilms.key, getTags.key, getActors.key, getStudios.key, getInaccessible.key, getProfiles.key]
        })
    }
    catch (error) {
        console.error(error);
        state.status.error(String(error))
        throw json(undefined, { revalidate: [] });
    }
})
