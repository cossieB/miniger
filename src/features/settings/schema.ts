import z from "zod"

/** The slider on the duplicates page goes from 0 (near-identical) to this */
export const MAX_DUPLICATE_THRESHOLD = 12

/**
 * Anything missing or unusable in the database falls back to its default, so a setting can be
 * added later (or a stored value be damaged) without breaking startup.
 */
export const THEMES = ["volt", "amber", "rose", "cobalt", "violet", "graphite", "daylight"] as const

export const SettingsSchema = z.object({
    /** the colours every window uses; each has a block in `styles/index.css` */
    theme: z.enum(THEMES).default("volt").catch("volt"),

    /** the player to open titles with instead of the system's default; empty uses the default */
    externalPlayer: z.string().max(1000).default("").catch(""),

    /** how big the posters in the grid are */
    posterSize: z.enum(["small", "medium", "large"]).default("medium").catch("medium"),
    showTitle: z.boolean().default(true).catch(true),
    showRating: z.boolean().default(true).catch(true),

    /** ids of the movie table's columns that are hidden */
    hiddenColumns: z.array(z.string()).max(50).default([]).catch([]),

    /** how many cast members autotag imports for a film */
    autotagCastLimit: z.number().int().min(1).max(100).default(5).catch(5),
    /** whether autotag replaces what a film or actor already has, or only fills in what is empty */
    autotagOverwrite: z.boolean().default(true).catch(true),

    /** carry on a film from where it was stopped, in the player and the miniplayer */
    rememberPlaybackPosition: z.boolean().default(true).catch(true),

    /** what a double-click on a poster in the grid does */
    doubleClickAction: z.enum(["play", "miniplayer", "external"]).default("play").catch("play"),

    /** reopen the page, view, sort order and side panel list from last time */
    restoreSession: z.boolean().default(true).catch(true),

    /** how long information toasts stay up, in seconds; 0 keeps them until dismissed */
    toastSeconds: z.number().int().min(0).max(600).default(6).catch(6),

    /** how many levels of subfolders a scan searches */
    scanMaxDepth: z.number().int().min(0).max(10).default(3).catch(3),
    /** file and folder names a scan skips, one wildcard pattern per line */
    scanIgnore: z.string().max(5000).default("").catch(""),

    transcodeQuality: z.enum(["high", "balanced", "small"]).default("balanced").catch("balanced"),
    transcodeSpeed: z.enum(["veryfast", "fast", "medium", "slow"]).default("fast").catch("fast"),
    /** 0 keeps the original size */
    transcodeHeight: z.union([z.literal(0), z.literal(1080), z.literal(720), z.literal(480)]).default(0).catch(0),
    transcodeAudio: z.enum(["copy", "aac"]).default("copy").catch("copy"),

    backupKeep: z.number().int().min(1).max(100).default(10).catch(10),
    /** a new backup is only made once the last one is this old; 0 backs up on every launch */
    backupEveryHours: z.number().int().min(0).max(24 * 30).default(24).catch(24),

    /** remembered from the duplicates page, not shown in the settings window */
    duplicateThreshold: z.number().int().min(0).max(MAX_DUPLICATE_THRESHOLD).default(2).catch(2),
})

export type Settings = z.infer<typeof SettingsSchema>

export const DEFAULT_SETTINGS: Settings = SettingsSchema.parse({})
