import type { FfprobeMetadata } from "./updateMetadata"

/** One film of a set of possible duplicates, with what is known about the file. */
export type Copy = {
    filmId: number
    title: string
    path: string
    /** resolution of the video stream; null until ffprobe has run on the file */
    width: number | null
    height: number | null
    seconds: number | null
    /** size of the file on disk, or failing that what ffprobe recorded */
    bytes: number | null
    /** the file could not be reached: deleted, or on a drive that is unplugged */
    unavailable: boolean
}

type FilmRow = {
    filmId: number
    title: string
    path: string
    /** JSON, as stored in the database */
    metadata: string | null
}

function parseMetadata(json: string | null): FfprobeMetadata["metadata"] | null {
    if (!json) return null
    try {
        return JSON.parse(json)
    } catch {
        return null
    }
}

/** A finite number greater than zero, or null (ffprobe reports numbers as strings). */
function positive(value: unknown): number | null {
    const n = Number(value)
    return Number.isFinite(n) && n > 0 ? n : null
}

/**
 * @param fileBytes the size of the movie file as the backend just found it on disk;
 * null if it could not be reached
 */
export function describeCopy(film: FilmRow, fileBytes: number | null): Copy {
    const metadata = parseMetadata(film.metadata)
    const video = metadata?.streams?.find(stream => stream.codec_type === "video")
    return {
        filmId: film.filmId,
        title: film.title,
        path: film.path,
        width: positive(video?.width),
        height: positive(video?.height),
        seconds: positive(metadata?.format?.duration),
        bytes: fileBytes ?? positive(metadata?.format?.size),
        unavailable: fileBytes === null,
    }
}

/**
 * Best copy first: the most pixels, then the biggest file. Resolution says more about quality
 * than size does, but two encodes of the same resolution differ mostly in bitrate.
 * Copies about which nothing is known sort last.
 */
export function rankCopies(copies: Copy[]): Copy[] {
    const pixels = (c: Copy) => (c.width ?? 0) * (c.height ?? 0)
    return [...copies].sort((a, b) => pixels(b) - pixels(a) || (b.bytes ?? 0) - (a.bytes ?? 0))
}
