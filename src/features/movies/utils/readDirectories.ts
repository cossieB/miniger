import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { state, type PlaylistFile } from "~/state";
import { getSettings } from "~/repositories/settingsRepository";
import { scanOptions } from "~/features/settings/options";

export async function readDirectories(dirs?: string[]) {
    let directories = dirs;

    if (!directories) {
        const selections = await open({ directory: true, multiple: true });
        if (selections == null) return null;
        directories = selections;
    }
    state.status.progress("Scanning for new files")
    // how deep to look and what to skip is chosen in the settings
    const options = scanOptions(await getSettings())
    const files: PlaylistFile[] = []

    const unreachable: string[] = []
    for (const directory of directories) {
        try {
            const fileList: { title: string, path: string }[] = await invoke('load_directory', { path: directory, ...options });
            for (const file of fileList) {
                files.push(file)
            }
        } catch (error) {
            // e.g. an external drive or network share that isn't connected right now
            console.error(`Could not scan ${directory}:`, error)
            unreachable.push(directory)
        }
    }
    if (unreachable.length > 0)
        state.status.warn(`Skipped ${unreachable.length} unreachable folder${unreachable.length > 1 ? "s" : ""}: ${unreachable.join(", ")}`)
    else
        state.status.clear()
    return files;
}

export type WatchedFolder = { path: string, profileId?: number }

/**
 * Scans folders that each belong to a profile. Folders saved before profiles existed have no
 * `profileId` and belong to the first profile. The scan results carry the profile they were found for.
 */
export async function readWatchedFolders(folders: WatchedFolder[]) {
    const byProfile = new Map<number, string[]>()
    for (const folder of folders) {
        const id = folder.profileId ?? state.profile.fallbackId()
        byProfile.set(id, [...(byProfile.get(id) ?? []), folder.path])
    }
    const files: { title: string, path: string, profileId: number }[] = []
    for (const [profileId, paths] of byProfile) {
        const found = await readDirectories(paths)
        for (const file of found ?? [])
            files.push({ title: file.title, path: file.path, profileId })
    }
    return files
}

export async function addFolderToSidebar() {
    const files = await readDirectories();
    files && state.sidePanel.setFiles(files);
};
