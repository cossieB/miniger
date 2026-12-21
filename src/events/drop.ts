import { invoke } from "@tauri-apps/api/core";
import { sep } from "@tauri-apps/api/path";
import { stat } from "@tauri-apps/plugin-fs"
import { state } from "../state";
import videoExtensions from "../videoExtensions.json"
import { getAllWindows } from "@tauri-apps/api/window";
import type { DropPayload } from "./types";
import { getSettings } from "~/repositories/settingsRepository";
import { scanOptions } from "~/features/settings/options";

let prevElem: HTMLElement | null = null;

getAllWindows().then(async windows => {
    const dropWindow = windows.find(w => w.label === "drag-drop")
    await dropWindow?.listen<DropPayload>("tauri://drag-drop", async event => {
        prevElem?.classList.remove("pt-5")
        prevElem = null;
        const pos = event.payload.position
        const target = document.elementFromPoint(pos.x, pos.y) as HTMLLIElement | null;
        const i = target?.dataset.i === undefined ? state.sidePanel.list.length : Number(target.dataset.i)

        const files = event.payload.paths;
        for (const path of files) {
            const details = await stat(path);
            if (details.isFile) {
                let idx = path.lastIndexOf(".")
                if (idx < 0)
                    continue;

                const extension = path.slice(idx + 1).toLowerCase();
                if (!extension) continue;


                if (["mpcpl", "asx", "m3u", "m3u8", "pls"].includes(extension)) {
                    const fileList: { title: string; path: string; }[] = await invoke("read_playlist", {
                        playlist: path
                    });
                    state.sidePanel.insertAt(i, fileList)
                }
                if (videoExtensions.includes(extension)) {
                    const title = path.slice(path.lastIndexOf(sep()) + 1)
                    state.sidePanel.insertAt(i, [{ title, path }])
                }
            }
            if (details.isDirectory) {
                const fileList: { title: string; path: string; }[] = await invoke("load_directory", {
                    path,
                    ...scanOptions(await getSettings())
                })
                state.sidePanel.insertAt(i, fileList)
            }
        }
    })

    await dropWindow?.listen<DropPayload>("tauri://drag-over", e => {
        const pos = e.payload.position
        const target = document.elementFromPoint(pos.x, pos.y) as HTMLLIElement | null;

        if (!target || !target.classList.contains("sidepanel-item")) {
            prevElem?.classList.remove("pt-5")
            prevElem = null;
            return
        };
        prevElem?.classList.remove("pt-5")
        target.classList.add("pt-5")
        prevElem = target
    })

    await dropWindow?.listen<DropPayload>("tauri://drag-leave", e => {
        prevElem?.classList.remove("pt-5")
        prevElem = null;
    })
});
