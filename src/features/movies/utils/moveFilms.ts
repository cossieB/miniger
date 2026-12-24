type Film = { path: string, filmId?: number }

export type MoveDeps = {
    /** The same file name in the chosen folder. */
    destination: (path: string) => Promise<string>
    moveFile: (from: string, to: string) => Promise<unknown>
    /** The film's id, for a file that was listed without one. `undefined` if it isn't in the library. */
    findFilmId: (path: string) => Promise<number | undefined>
    /** Saves the new path. Returns whether it worked. */
    updatePath: (filmId: number, path: string) => Promise<boolean>
    /** A file is now at its new path. */
    onMoved: (from: string, to: string) => void
    /** About to start on a file, counting from 1. */
    onProgress: (file: number, total: number) => void
}

/**
 * Moves files one at a time, keeping the library in step with the disk. A file that can't be moved
 * is reported in `failures` and doesn't stop the others.
 */
export async function moveFilms(films: Film[], deps: MoveDeps) {
    let moved = 0
    const failures: string[] = []
    // the side panel can list the same file twice
    const unique = new Map(films.map(film => [film.path, film]))

    for (const [i, { path, filmId }] of [...unique.values()].entries()) {
        deps.onProgress(i + 1, unique.size)
        try {
            const newPath = await deps.destination(path)
            if (newPath === path) continue
            const id = filmId ?? await deps.findFilmId(path)
            await deps.moveFile(path, newPath)
            if (id !== undefined && !await deps.updatePath(id, newPath)) {
                await deps.moveFile(newPath, path)
                failures.push(`Could not update the database, so ${path} was not moved.`)
                continue
            }
            deps.onMoved(path, newPath)
            moved++
        } catch (error) {
            failures.push(error instanceof Error ? error.message : String(error))
        }
    }

    return { moved, failures }
}
