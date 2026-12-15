import { allTags } from "~/repositories/tagRepository"
import { profileQuery } from "~/features/profiles/profileQuery"

/** Tags used in the active profile. */
export const getTags = profileQuery(async (profileId: number) => {
    return allTags(profileId)
}, 'getTags')
