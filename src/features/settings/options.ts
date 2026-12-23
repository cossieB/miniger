import type { Settings } from "~/repositories/settingsRepository"

/** One entry of a dropdown. */
export type Choice<T> = { value: T, label: string }

/** `swatch` is the background and accent shown in the picker, matching `styles/index.css`. */
export const THEME_CHOICES: (Choice<Settings["theme"]> & { swatch: [string, string] })[] = [
    { value: "volt", label: "Volt", swatch: ["oklch(15% 0.014 145)", "oklch(80% 0.24 145)"] },
    { value: "amber", label: "Amber", swatch: ["oklch(15% 0.014 75)", "oklch(80% 0.17 75)"] },
    { value: "rose", label: "Rose", swatch: ["oklch(15% 0.014 350)", "oklch(74% 0.19 350)"] },
    { value: "cobalt", label: "Cobalt", swatch: ["oklch(15% 0.014 255)", "oklch(74% 0.15 255)"] },
    { value: "violet", label: "Violet", swatch: ["oklch(15% 0.014 305)", "oklch(74% 0.17 305)"] },
    { value: "graphite", label: "Graphite", swatch: ["oklch(15% 0.004 250)", "oklch(85% 0.02 250)"] },
    { value: "daylight", label: "Daylight", swatch: ["oklch(96.5% 0.006 145)", "oklch(50% 0.15 145)"] },
]

/** Lines of the "skip these" setting as patterns: blank lines and `#` comments are dropped. */
export function parseIgnorePatterns(text: string) {
    return text
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(line => line !== "" && !line.startsWith("#"))
}

/** The options a folder scan takes, as `load_directory` expects them. */
export function scanOptions(settings: Pick<Settings, "scanMaxDepth" | "scanIgnore">) {
    return {
        maxDepth: settings.scanMaxDepth,
        ignore: parseIgnorePatterns(settings.scanIgnore),
    }
}

export const DOUBLE_CLICK_CHOICES: Choice<Settings["doubleClickAction"]>[] = [
    { value: "play", label: "Play in the player" },
    { value: "miniplayer", label: "Play in the miniplayer" },
    { value: "external", label: "Open in external player" },
]

export const POSTER_SIZE_CHOICES: Choice<Settings["posterSize"]>[] = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium (default)" },
    { value: "large", label: "Large" },
]

/**
 * The columns of the movie table that can be chosen. The ids are the ones in
 * `features/movies/components/MoviesTable/columns.tsx`, so keep the two in step.
 * The title is always shown: without it a row can't be told apart.
 */
export const MOVIE_COLUMNS: { id: string, label: string, always?: boolean }[] = [
    { id: "title", label: "Title", always: true },
    { id: "studioName", label: "Studio" },
    { id: "actors", label: "Cast" },
    { id: "tags", label: "Tags" },
    { id: "rating", label: "Rating" },
    { id: "releaseDate", label: "Released" },
    { id: "duration", label: "Length" },
    { id: "size", label: "Size" },
    { id: "bit_rate", label: "Bit rate" },
    { id: "format", label: "Format" },
    { id: "resolution", label: "Resolution" },
    { id: "dateAdded", label: "Added" },
    { id: "path", label: "Path" },
]

/** TanStack's `columnVisibility` for the hidden columns; the title can't be hidden. */
export function columnVisibility(hidden: readonly string[]): Record<string, boolean> {
    const always = new Set(MOVIE_COLUMNS.filter(column => column.always).map(column => column.id))
    return Object.fromEntries(hidden.filter(id => !always.has(id)).map(id => [id, false]))
}

export const CAST_LIMIT_CHOICES: Choice<number>[] = [3, 5, 10, 15, 20, 30].map(n => ({
    value: n,
    label: `${n} cast members` + (n === 5 ? " (default)" : ""),
}))

export const TOAST_CHOICES: Choice<number>[] = [
    { value: 3, label: "3 seconds" },
    { value: 6, label: "6 seconds (default)" },
    { value: 10, label: "10 seconds" },
    { value: 20, label: "20 seconds" },
    { value: 0, label: "Stay until dismissed" },
]

export const DEPTH_CHOICES: Choice<number>[] = [0, 1, 2, 3, 4, 5, 6, 8, 10].map(depth => ({
    value: depth,
    label: (depth === 0 ? "Only the folder itself" : depth === 1 ? "1 level of subfolders" : `${depth} levels of subfolders`)
        + (depth === 3 ? " (default)" : ""),
}))

export const BACKUP_KEEP_CHOICES: Choice<number>[] = [3, 5, 10, 20, 50].map(n => ({ value: n, label: `${n} backups` }))

export const BACKUP_INTERVAL_CHOICES: Choice<number>[] = [
    { value: 0, label: "Every time the app starts" },
    { value: 24, label: "At most once a day" },
    { value: 72, label: "At most every 3 days" },
    { value: 168, label: "At most once a week" },
]

export const QUALITY_CHOICES: Choice<Settings["transcodeQuality"]>[] = [
    { value: "high", label: "High quality" },
    { value: "balanced", label: "Balanced" },
    { value: "small", label: "Smaller files" },
]

export const SPEED_CHOICES: Choice<Settings["transcodeSpeed"]>[] = [
    { value: "veryfast", label: "Very fast" },
    { value: "fast", label: "Fast" },
    { value: "medium", label: "Medium" },
    { value: "slow", label: "Slow" },
]

export const HEIGHT_CHOICES: Choice<Settings["transcodeHeight"]>[] = [
    { value: 0, label: "Original size" },
    { value: 1080, label: "At most 1080p" },
    { value: 720, label: "At most 720p" },
    { value: 480, label: "At most 480p" },
]

export const AUDIO_CHOICES: Choice<Settings["transcodeAudio"]>[] = [
    { value: "copy", label: "Keep original" },
    { value: "aac", label: "Convert to AAC" },
]

// x264 CRF: lower is better quality and bigger files. 23 is ffmpeg's own default.
export const QUALITY_CRF = { high: 18, balanced: 23, small: 28 } as const

export type TranscodeSettings = Pick<Settings, "transcodeQuality" | "transcodeSpeed" | "transcodeHeight" | "transcodeAudio">

/** Just the transcode part of the settings, as a copy a single video can change. */
export function transcodeChoices(settings: TranscodeSettings): TranscodeSettings {
    return {
        transcodeQuality: settings.transcodeQuality,
        transcodeSpeed: settings.transcodeSpeed,
        transcodeHeight: settings.transcodeHeight,
        transcodeAudio: settings.transcodeAudio,
    }
}

/** The options the `transcode` command takes. */
export function transcodeOptions(settings: TranscodeSettings) {
    return {
        crf: QUALITY_CRF[settings.transcodeQuality],
        preset: settings.transcodeSpeed,
        maxHeight: settings.transcodeHeight || null,
        audio: settings.transcodeAudio,
    }
}
