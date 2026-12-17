import type { FilmFilters } from "~/repositories/filmsRepository";

const TEXT = ["afterDate", "beforeDate", "addedAfter", "addedBefore", "resolution", "videoCodec", "audioCodec", "extension"] as const
const NUMBERS = ["studioId", "addedWithinDays", "minRating", "maxRating", "minDuration", "maxDuration", "minSize", "maxSize"] as const

/** Drops empty values, so the result is what gets put in the URL or saved in a playlist */
export function cleanFilmFilters(filters: FilmFilters): FilmFilters {
    return Object.fromEntries(Object.entries(filters).filter(([key, v]) =>
        v !== undefined && v !== null && v !== ""
        && !(Array.isArray(v) && v.length === 0)
        && !((key === "match" || key === "tagMatch") && v === "all")
    ))
}

export function encodeFilmFilters(filters: FilmFilters): URLSearchParams {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(cleanFilmFilters(filters))) {
        params.set(key, Array.isArray(value) ? value.join(",") : String(value));
    }
    return params;
}

export function decodeFilmFilters(params: URLSearchParams): FilmFilters {
    const filters: Record<string, unknown> = {};
    for (const key of TEXT) filters[key] = params.get(key);
    for (const key of NUMBERS) {
        const n = Number(params.get(key) || NaN);
        if (!isNaN(n)) filters[key] = n;
    }
    filters.actorIds = params.get("actorIds")?.split(",").map(Number).filter(n => !isNaN(n));
    filters.tags = params.get("tags")?.split(",").filter(Boolean);
    if (params.get("match") === "any") filters.match = "any";
    if (params.get("tagMatch") === "any") filters.tagMatch = "any";
    return cleanFilmFilters(filters as FilmFilters);
}
