import z from "zod"

const SortCriterionSchema = z.array(z.object({
    id: z.enum(["title", "rating", "releaseDate", "path", "studioName", "dateAdded", "duration", "size", "bit_rate"]).catch("title"),
    desc: z.boolean().default(false)
})).default([]).catch([])

const ActorsSortSchema = z.array(z.object({
    id: z.enum(["name", "gender", "dob", "nationality", "image", "appearances", "createdAt"]),
    desc: z.boolean().default(false)
})).default([]).catch([])

export const SessionSchema = z.object({
    list: z.array(z.object({
        path: z.string(),
        title: z.string()
    })).catch([]).default([]),
    treeWidth: z.number().min(0.05).max(0.25).default(0.10).catch(0.10),
    sidePanelWidth: z.number().min(0.05).max(0.25).default(0.10).catch(0.10),
    /** the miniplayer's height as a fraction of the window height; unset until it has been saved once */
    miniplayerHeight: z.number().min(0.05).max(0.9).optional().catch(undefined),
    location: z.string().regex(/^\/(movies|actors|studios|tags|play)/i).default("/").catch("/"),
    view: z.enum(["grid", "table"]).default("grid").catch("grid"),
    sort: SortCriterionSchema,
    actorsSort: ActorsSortSchema
})

export type SessionJSON = z.infer<typeof SessionSchema>