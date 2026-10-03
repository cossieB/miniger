import type { FilmFilters } from "~/repositories/filmsRepository";

export function encodeFilmFilters(filters: FilmFilters): URLSearchParams {
    const params = new URLSearchParams();

    if (filters.actorIds && filters.actorIds.length > 0) {
        params.set('actorIds', filters.actorIds.join(','));
    }

    if (filters.tags && filters.tags.length > 0) {
        // filter(Boolean) ensures we don't accidentally join empty strings
        params.set('tags', filters.tags.filter(Boolean).join(','));
    }

    if (filters.studioId !== undefined && filters.studioId !== null) {
        params.set('studioId', filters.studioId.toString());
    }

    if (filters.afterDate) {
        params.set('afterDate', filters.afterDate);
    }

    if (filters.beforeDate) {
        params.set('beforeDate', filters.beforeDate);
    }

    return params;
}

export function decodeFilmFilters(params: URLSearchParams): FilmFilters {
    const filters: FilmFilters = {};

    const actorIdsParam = params.get('actorIds');
    if (actorIdsParam) {
        filters.actorIds = actorIdsParam
            .split(',')
            .map(id => Number(id))
            .filter(id => !isNaN(id)); 
    }

    const tagsParam = params.get('tags');
    if (tagsParam) {
        filters.tags = tagsParam.split(',').filter(Boolean);
    }

    const studioIdParam = params.get('studioId');
    if (studioIdParam) {
        const parsedId = Number(studioIdParam);
        if (!isNaN(parsedId)) {
            filters.studioId = parsedId;
        }
    }

    const afterDate = params.get('afterDate');
    if (afterDate) {
        filters.afterDate = afterDate;
    }

    const beforeDate = params.get('beforeDate');
    if (beforeDate) {
        filters.beforeDate = beforeDate;
    }

    return filters;
}