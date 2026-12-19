import { useAction, useSubmission } from "@solidjs/router"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { open } from "@tauri-apps/plugin-dialog"
import { BaseDirectory, readTextFile, writeTextFile } from "@tauri-apps/plugin-fs"
import { Loader, Trash2Icon } from "lucide-solid"
import { createResource, createSignal, For, onMount, Show } from "solid-js"
import { readWatchedFolders } from "~/features/movies/utils/readDirectories"
import styles from "./Windows.module.css"
import { addFilesToDatabase } from "~/features/movies/api"
import { loadProfiles } from "~/features/profiles/api"
import { state } from "~/state"
import type { StatusEvent } from "~/events/types"

export function Settings() {
    let scanNowBtn!: HTMLButtonElement
    const [hasChanged, setHasChanged] = createSignal(false)
    const [data, { mutate, refetch }] = createResource(readFile, {
        initialValue: []
    })
    // this window runs in its own webview, so it reads the profiles from the database itself
    const [profiles] = createResource(() => loadProfiles().then(() => state.profile.list), {
        initialValue: []
    })
    onMount(() => {
        scanNowBtn.focus()
    })
    const action = useAction(addFilesToDatabase)
    const submissions = useSubmission(addFilesToDatabase)
    return (
        <div 
            oncontextmenu={e => e.preventDefault()}
            class={styles.settings}            
        >
            <span>Folders</span>
            <button                
                disabled={submissions.pending}
                onclick={async () => {
                    const dirs = await open({ multiple: true, directory: true });
                    if (!dirs?.length) return;
                    mutate(p => [...p, ...dirs.map(x => ({ path: x, scanOnStart: true, profileId: state.profile.activeId }))]);
                    setHasChanged(true);
                }}>
                Add Folder
            </button>
            <Show when={!hasChanged()}>
                <button
                    ref={scanNowBtn}
                    disabled={submissions.pending}
                    onclick={async () => {
                        const files = await readWatchedFolders(data())
                        if (!files.length) return;
                        const window = getCurrentWindow()
                        window.emitTo("main", "status", { kind: "progress", message: "Scanning for new files" } satisfies StatusEvent);
                        await action(files);
                        await window.emitTo("main", "update-films");
                        window.close()
                    }}
                >
                    Scan Now
                </button>
            </Show>
            <table>
                <thead>
                    <tr>
                        <th>Folder</th>
                        <th>Profile</th>
                        <th>Scan on startup</th>
                        <th></th>
                    </tr>
                </thead>
                <tbody>
                    <For each={data()}>
                        {(item, i) =>
                            <tr>
                                <td> {item.path} </td>
                                <td>
                                    <select
                                        aria-label="Profile"
                                        onchange={(e) => {
                                            const profileId = Number(e.currentTarget.value)
                                            mutate(p => {
                                                p[i()].profileId = profileId;
                                                return p
                                            })
                                            setHasChanged(true)
                                        }}
                                    >
                                        <For each={profiles()}>
                                            {profile =>
                                                <option
                                                    value={profile.profileId}
                                                    selected={profile.profileId === (item.profileId ?? state.profile.fallbackId())}
                                                >
                                                    {profile.name}
                                                </option>
                                            }
                                        </For>
                                    </select>
                                </td>
                                <td>
                                    <input
                                        type="checkbox"
                                        checked={item.scanOnStart}
                                        onchange={(e) => {
                                            mutate(p => {
                                                p[i()].scanOnStart = e.currentTarget.checked;
                                                return p
                                            })
                                        }}
                                    />
                                </td>
                                
                                <td>
                                    <button
                                        onclick={() => {
                                            mutate(p => p.filter((_, j) => j != i()))
                                            setHasChanged(true);
                                        }}>
                                        <Trash2Icon color="var(--danger-500)" />
                                    </button>
                                </td>
                            </tr>
                        }
                    </For>
                </tbody>
            </table>
            <div>
                <button   
                    disabled={submissions.pending}         
                    onclick={async () => {
                        const folders = data().map(x => ({ ...x, profileId: x.profileId ?? state.profile.fallbackId() }))
                        await writeTextFile("watch.json", JSON.stringify(folders), {
                            baseDir: BaseDirectory.AppData
                        })
                        setHasChanged(false)
                    }}>
                    Save
                </button>
                <button
                    disabled={submissions.pending}
                    onclick={async () => {
                        await refetch()
                        setHasChanged(false)
                    }}
                >
                    Reset
                </button>
            </div>
            <Show when={submissions.pending}>
                <div class={`${styles.loader}`}>
                    <Loader class="animate-spin" />
                </div>
            </Show>
        </div>
    )
}

async function readFile() {
    try {
        const text = await readTextFile("watch.json", {
            baseDir: BaseDirectory.AppData
        })
        return JSON.parse(text) as WatchJSON[]
    }
    catch (error) {
        return []
    }
}

export type WatchJSON = {
    path: string
    scanOnStart: boolean
    /** Profile the folder's files are added to. Folders saved before profiles existed have none. */
    profileId?: number
}