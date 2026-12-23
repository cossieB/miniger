/** Mixes an id with a seed into a number that looks unrelated to either. */
function scramble(id: number, seed: number) {
    let x = Math.imul(id ^ seed, 0x45d9f3b)
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b)
    return (x ^ (x >>> 16)) >>> 0
}

/**
 * A selection that looks random but is the same for the same seed, so it doesn't reshuffle
 * each time the page is opened, or when a film is added or removed elsewhere in the library.
 */
export function pickRandom<T extends { filmId: number }>(films: readonly T[], seed: number, count: number) {
    return [...films]
        .sort((a, b) => scramble(a.filmId, seed) - scramble(b.filmId, seed))
        .slice(0, count)
}

/**
 * Films released on this month and day, in this year or an earlier one, newest first.
 * Outside leap years, films from 29 February are shown on the 28th.
 */
export function releasedOn<T extends { releaseDate: string | null }>(films: readonly T[], today: Date) {
    const two = (n: number) => String(n).padStart(2, "0")
    const year = today.getFullYear()
    const days = [`${two(today.getMonth() + 1)}-${two(today.getDate())}`]
    const leap = new Date(year, 1, 29).getMonth() === 1
    if (days[0] === "02-28" && !leap) days.push("02-29")

    return films
        .filter(film => film.releaseDate
            && days.includes(film.releaseDate.slice(5, 10))
            && Number(film.releaseDate.slice(0, 4)) <= year)
        .sort((a, b) => b.releaseDate!.localeCompare(a.releaseDate!))
}
