import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";
import { state, type PlaylistFile } from "~/state";

export async function readDirectories(dirs?: string[]) {
    let directories = dirs;

    if (!directories) {
        const selections = await open({ directory: true, multiple: true });
        if (selections == null) return null;
        directories = selections;
    }
    state.status.setStatus("Scanning for new files")
    const files: PlaylistFile[] = []

    for (const directory of directories) {
        const fileList: { title: string, path: string }[] = await invoke('load_directory', { path: directory });
        for (const file of fileList) {
            files.push(file)
        }
    }
    state.status.setStatus("✓ Scanning for new files", true)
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
