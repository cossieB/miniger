import { sql } from "kysely";
import { db } from "~/kysely/database";

const ACTIVE_KEY = "active_profile_id"

export const MAX_PROFILE_NAME_LENGTH = 40

export function allProfiles() {
    return db
        .selectFrom("profile")
        .selectAll("profile")
        .select(eb =>
            eb.selectFrom("film")
                .select(sql<number>`COUNT(*)`.as("n"))
                .whereRef("film.profileId", "=", "profile.profileId")
                .as("films")
        )
        .orderBy("profile.sortOrder")
        .orderBy(sql`LOWER(profile.name)`)
        .execute()
}

export function createProfile(p: { name: string, icon: string }) {
    return db
        .insertInto("profile")
        .values({
            name: p.name,
            icon: p.icon,
            sortOrder: sql<number>`COALESCE((SELECT MAX(sort_order) FROM profile), -1) + 1`
        })
        .returningAll()
        .executeTakeFirstOrThrow()
}

export function updateProfile(profileId: number, p: { name?: string, icon?: string }) {
    return db
        .updateTable("profile")
        .set(p)
        .where("profileId", "=", profileId)
        .returningAll()
        .executeTakeFirstOrThrow()
}

/**
 * Deleting a profile also deletes its films (and, through the foreign keys, their
 * tags and cast links). The files on disk are never touched.
 * The last remaining profile can't be deleted.
 */
export function deleteProfile(profileId: number) {
    return db.transaction().execute(async tx => {
        const { n } = await tx
            .selectFrom("profile")
            .select(sql<number>`COUNT(*)`.as("n"))
            .executeTakeFirstOrThrow()
        if (Number(n) <= 1)
            throw new Error("You need at least one profile.")
        await tx.deleteFrom("profile").where("profileId", "=", profileId).execute()
    })
}

export async function getActiveProfileId() {
    const row = await db
        .selectFrom("appSetting")
        .select("value")
        .where("key", "=", ACTIVE_KEY)
        .executeTakeFirst()
    const id = Number(row?.value)
    return Number.isInteger(id) ? id : null
}

export function setActiveProfileId(profileId: number) {
    return db
        .insertInto("appSetting")
        .values({ key: ACTIVE_KEY, value: String(profileId) })
        .onConflict(oc => oc.column("key").doUpdateSet({ value: String(profileId) }))
        .execute()
}
