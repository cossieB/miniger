import { appDataDir, join } from "@tauri-apps/api/path";
import { db } from "~/kysely/database";
import { DatabaseBackupManager } from "./backup.service"; 
import { DEFAULT_SETTINGS, type Settings } from "./settingsRepository";

const HOUR_MS = 60 * 60 * 1000

export async function initBackup(settings: Pick<Settings, "backupKeep" | "backupEveryHours"> = DEFAULT_SETTINGS) {
    const baseDir = await appDataDir();
    const backupDir = await join(baseDir, "backups");
    const liveDbPath = await join(baseDir, "mngr.db"); 

    const backupManager = new DatabaseBackupManager(db, {
        backupDir,
        liveDbPath,
        maxBackups: settings.backupKeep,
        backupIntervalMs: settings.backupEveryHours * HOUR_MS
    });

    await backupManager.backupDb();
}