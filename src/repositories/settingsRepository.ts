import { db } from "~/kysely/database"
import { DEFAULT_SETTINGS, SettingsSchema, type Settings } from "~/features/settings/schema"

// the schema has no database import, so the rest of the app can use it without pulling one in
export { DEFAULT_SETTINGS, MAX_DUPLICATE_THRESHOLD, SettingsSchema, THEMES, type Settings } from "~/features/settings/schema"

/** Every setting lives in `app_setting` as one row: key `setting.<name>`, value as JSON. */
const PREFIX = "setting."

export async function getSettings(): Promise<Settings> {
    try {
        const rows = await db
            .selectFrom("appSetting")
            .select(["key", "value"])
            .where("key", "like", PREFIX + "%")
            .execute()
        const stored: Record<string, unknown> = {}
        for (const { key, value } of rows) {
            try {
                stored[key.slice(PREFIX.length)] = JSON.parse(value)
            } catch {
                // a damaged value counts as not set
            }
        }
        return SettingsSchema.parse(stored)
    } catch (error) {
        // the app has to start even if the settings can't be read
        console.error("Could not read the settings", error)
        return DEFAULT_SETTINGS
    }
}

export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
    const json = JSON.stringify(value)
    return db
        .insertInto("appSetting")
        .values({ key: PREFIX + key, value: json })
        .onConflict(oc => oc.column("key").doUpdateSet({ value: json }))
        .execute()
}
