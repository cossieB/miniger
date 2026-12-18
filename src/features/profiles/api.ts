import { action, query } from "@solidjs/router";
import { batch } from "solid-js";
import { state } from "~/state";
import * as profileRepo from "~/repositories/profileRepository";
import * as filmRepo from "~/repositories/filmsRepository";
import { deleteFilmImages } from "~/utils/deleteImages";
import { setAppliedFilters } from "~/features/movies/contexts/MovieDataContext";

export const DEFAULT_PROFILE_NAME = "Movies"
export const DEFAULT_PROFILE_ICON = "film"

export const getProfiles = query(async () => {
    return profileRepo.allProfiles()
}, 'profiles')

let loading: Promise<void> | null = null

/**
 * Reads the profiles and the remembered active profile from the database into `state.profile`.
 * Every window that shows library data needs this once before it queries films
 * (the main window does it on startup, secondary windows run in their own webview).
 * Safe to call repeatedly: it only hits the database once.
 */
export function loadProfiles() {
    loading ??= (async () => {
        let list = await profileRepo.allProfiles()
        if (list.length === 0) {
            await profileRepo.createProfile({ name: DEFAULT_PROFILE_NAME, icon: DEFAULT_PROFILE_ICON })
            list = await profileRepo.allProfiles()
        }
        const stored = await profileRepo.getActiveProfileId()
        const activeId = list.some(p => p.profileId === stored) ? stored! : list[0].profileId
        batch(() => {
            state.profile.setList(list)
            state.profile.setActiveId(activeId)
            state.profile.setLoaded(true)
        })
    })().catch(error => {
        loading = null
        throw error
    })
    return loading
}

/** Re-reads the profile list after it changed, keeping the active profile unless it no longer exists. */
async function refreshProfiles() {
    const list = await profileRepo.allProfiles()
    let activeId = state.profile.activeId
    if (!list.some(p => p.profileId === activeId)) {
        activeId = list[0].profileId
        await profileRepo.setActiveProfileId(activeId)
    }
    batch(() => {
        state.profile.setList(list)
        state.profile.setActiveId(activeId)
    })
}

/** Makes another profile the active one. Everything that is scoped to a profile refetches on its own. */
export async function switchProfile(profileId: number) {
    if (profileId === state.profile.activeId) return
    if (!state.profile.list.some(p => p.profileId === profileId)) return
    batch(() => {
        state.profile.setActiveId(profileId)
        // facet choices (tags, actors, ...) belong to the previous profile's library
        setAppliedFilters({ studioIds: undefined, videoCodecs: undefined, tags: undefined, actorIds: undefined })
    })
    try {
        await profileRepo.setActiveProfileId(profileId)
    }
    catch (error) {
        console.error(error)
        state.status.error("Couldn't remember the selected profile: " + String(error))
    }
}

export function cleanProfileName(name: string) {
    return name.trim().replace(/\s+/g, " ").slice(0, profileRepo.MAX_PROFILE_NAME_LENGTH)
}

function friendlyError(error: unknown, name?: string) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/UNIQUE/i.test(msg)) return `You already have a profile called "${name}".`
    return msg
}

export type ProfileResult = { ok: true } | { ok: false, error: string }

export const createProfile = action(async (input: { name: string, icon: string }): Promise<ProfileResult> => {
    const name = cleanProfileName(input.name)
    if (!name) return { ok: false, error: "Give the profile a name." }
    try {
        await profileRepo.createProfile({ name, icon: input.icon })
        await refreshProfiles()
        return { ok: true }
    }
    catch (error) {
        return { ok: false, error: friendlyError(error, name) }
    }
}, "createProfile")

export const editProfile = action(async (input: { profileId: number, name: string, icon: string }): Promise<ProfileResult> => {
    const name = cleanProfileName(input.name)
    if (!name) return { ok: false, error: "Give the profile a name." }
    try {
        await profileRepo.updateProfile(input.profileId, { name, icon: input.icon })
        await refreshProfiles()
        return { ok: true }
    }
    catch (error) {
        return { ok: false, error: friendlyError(error, name) }
    }
}, "editProfile")

export const removeProfile = action(async (profileId: number): Promise<ProfileResult> => {
    try {
        if (profileId === state.profile.activeId) {
            // never leave the app pointing at a profile that is about to disappear
            const next = state.profile.list.find(p => p.profileId !== profileId)
            if (!next) return { ok: false, error: "You need at least one profile." }
            await switchProfile(next.profileId)
        }
        const filmIds = await filmRepo.filmIdsByProfile(profileId)
        await profileRepo.deleteProfile(profileId)
        await deleteFilmImages(filmIds)
        await refreshProfiles()
        return { ok: true }
    }
    catch (error) {
        return { ok: false, error: friendlyError(error) }
    }
}, "removeProfile")
