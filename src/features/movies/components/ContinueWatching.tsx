import { useNavigate } from "@solidjs/router"
import { createResource, Show } from "solid-js"
import { formatTime } from "~/features/media/utils/resume"
import { findInProgress, loadProgress } from "~/repositories/progressRepository"
import { state } from "~/state"
import { preferences } from "~/state/preferences"
import { progressByFilm } from "~/state/progress"
import { openFilm } from "../utils/openFilm"
import { FilmRow } from "./FilmRow"

export function ContinueWatching() {
    const navigate = useNavigate()
    // read again when the profile changes, or a position is saved or cleared
    const [films] = createResource(
        () => ({ profileId: state.profile.activeId, saved: JSON.stringify(progressByFilm) }),
        async ({ profileId }) => {
            try {
                await loadProgress()
                return await findInProgress(profileId)
            } catch (error) {
                // the rest of the home page works without this
                console.error("Could not read what was being watched", error)
                return []
            }
        },
        { initialValue: [] }
    )

    // an external player can't carry on from a position, so those open in the app's player
    const action = () => preferences.doubleClickAction === "miniplayer" ? "miniplayer" : "play"

    return (
        <Show when={preferences.rememberPlaybackPosition}>
            <FilmRow
                title="Continue Watching"
                films={films.latest.map(film => ({
                    ...film,
                    detail: `${formatTime(film.duration - film.position)} left`,
                    progress: film.position / film.duration,
                }))}
                onOpen={film => openFilm(film, action(), navigate)}
            />
        </Show>
    )
}
