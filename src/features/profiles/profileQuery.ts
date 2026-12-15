import { query } from "@solidjs/router";
import { state } from "~/state";

/**
 * Like `query`, but the wrapped function gets the active profile's id as its first argument,
 * and the id is part of the cache key.
 *
 * Calling the result inside a reactive scope (`createAsync(() => getFilms())`) subscribes to the
 * active profile, so switching profile refetches without any extra wiring.
 * `.key` stays the plain name, so `revalidate(getFilms.key)` still refreshes every profile's entries.
 */
export function profileQuery<A extends unknown[], R>(
    fn: (profileId: number, ...args: A) => Promise<R>,
    name: string
) {
    const cached = query(fn, name) as unknown as ((profileId: number, ...args: A) => Promise<R>) & {
        key: string
        keyFor: (profileId: number, ...args: A) => string
    }
    const scoped = (...args: A) => cached(state.profile.activeId, ...args)
    return Object.assign(scoped, {
        key: cached.key,
        keyFor: (...args: A) => cached.keyFor(state.profile.activeId, ...args)
    })
}
