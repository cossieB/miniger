/// <reference types="node" />

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { DatabaseSync as DatabaseSyncType } from "node:sqlite";
import {
    CamelCasePlugin, CompiledQuery, Kysely, SqliteAdapter, SqliteIntrospector, SqliteQueryCompiler,
    type DatabaseConnection, type Dialect, type Driver, type QueryResult
} from "kysely";
import type { DB } from "~/kysely/schema";

// loaded at runtime: vite doesn't know the experimental `node:sqlite` builtin and refuses to bundle it
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite")
type DatabaseSync = DatabaseSyncType

const migrationsDir = path.resolve(import.meta.dirname, "../../src-tauri/src/migrations")

/** Kysely driver on top of node's built-in SQLite, so repositories can be tested against a real database. */
class NodeSqliteConnection implements DatabaseConnection {
    constructor(private sqlite: DatabaseSync) { }

    async executeQuery<R>(q: CompiledQuery): Promise<QueryResult<R>> {
        const rows = this.sqlite.prepare(q.sql).all(...(q.parameters as any[])) as R[]
        return { rows }
    }
    async *streamQuery<R>(): AsyncIterableIterator<QueryResult<R>> {
        throw new Error("not supported")
    }
}

class NodeSqliteDriver implements Driver {
    private connection: NodeSqliteConnection
    constructor(private sqlite: DatabaseSync) {
        this.connection = new NodeSqliteConnection(sqlite)
    }
    async init() { }
    async acquireConnection() { return this.connection }
    async beginTransaction() { this.sqlite.exec("BEGIN") }
    async commitTransaction() { this.sqlite.exec("COMMIT") }
    async rollbackTransaction() { this.sqlite.exec("ROLLBACK") }
    async releaseConnection() { }
    async destroy() { }
}

/** A fresh in-memory database with every migration applied, wrapped like the app's `db`. */
export function createTestDb() {
    const sqlite = new DatabaseSync(":memory:")
    sqlite.exec("PRAGMA foreign_keys=ON")
    sqlite.exec(readFileSync(path.join(migrationsDir, "schema.sql"), "utf8"))
    const db = new Kysely<DB>({
        dialect: {
            createAdapter: () => new SqliteAdapter(),
            createDriver: () => new NodeSqliteDriver(sqlite),
            createIntrospector: (db) => new SqliteIntrospector(db),
            createQueryCompiler: () => new SqliteQueryCompiler(),
        } satisfies Dialect,
        plugins: [new CamelCasePlugin()],
    })
    return {
        db,
        sqlite,
        /** Runs the profiles migration (kept separate so tests can seed pre-profile data first). */
        migrateProfiles: () => ["002_profiles.sql", "003_ratings_playlists.sql"]
            .forEach(file => sqlite.exec(readFileSync(path.join(migrationsDir, file), "utf8"))),
    }
}
