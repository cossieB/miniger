import { createAsync, revalidate, useAction } from "@solidjs/router";
import { confirm } from "@tauri-apps/plugin-dialog";
import { CheckIcon, PencilIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-solid";
import { createSignal, For, onMount, Show, Suspense } from "solid-js";
import { createProfile, editProfile, getProfiles, removeProfile, switchProfile, type ProfileResult } from "~/features/profiles/api";
import { ProfileIcon, ProfileIconPicker } from "~/features/profiles/components/ProfileIcon";
import { state } from "~/state";
import styles from "./Profiles.module.css"

const SUGGESTIONS = [
    { name: "TV Shows", icon: "tv" },
    { name: "Anime", icon: "sparkles" },
    { name: "Documentaries", icon: "library" },
    { name: "Cartoons", icon: "baby" },
]

export function Profiles() {
    const profiles = createAsync(() => getProfiles(), { initialValue: [] })
    const create = useAction(createProfile)
    const edit = useAction(editProfile)
    const remove = useAction(removeProfile)

    const [editingId, setEditingId] = createSignal<number | null>(null)
    const [error, setError] = createSignal("")

    // counts change whenever films are added or moved elsewhere
    onMount(() => void revalidate(getProfiles.key))

    async function run(promise: Promise<ProfileResult>) {
        const result = await promise
        setError(result.ok ? "" : result.error)
        return result.ok
    }

    async function handleDelete(profileId: number, name: string, films: number) {
        const message = films > 0
            ? `Delete "${name}" and remove its ${films} title${films == 1 ? "" : "s"} from Miniger? Your video files are not deleted. Tip: move titles to another profile first if you want to keep them.`
            : `Delete the profile "${name}"?`
        if (!await confirm(message, { kind: "warning", title: "Delete profile" })) return
        await run(remove(profileId))
    }

    return (
        <div class={`${styles.page} scrollable`}>
            <h1>Profiles</h1>
            <p class={styles.intro}>
                Keep movies, TV shows, anime and more in separate libraries. Each profile has its own titles, tags and folders;
                actors and studios are shared.
            </p>

            <Show when={error()}>
                <p class={styles.error} role="alert">{error()}</p>
            </Show>

            <Suspense>
                <ul class={styles.list}>
                    <For each={profiles()}>
                        {profile =>
                            <li classList={{ [styles.active]: profile.profileId === state.profile.activeId }}>
                                <Show
                                    when={editingId() === profile.profileId}
                                    fallback={
                                        <div class={styles.row}>
                                            <ProfileIcon name={profile.icon} size={22} />
                                            <div class={styles.name}>
                                                <strong>{profile.name}</strong>
                                                <span>{Number(profile.films ?? 0)} title{Number(profile.films ?? 0) == 1 ? "" : "s"}</span>
                                            </div>
                                            <Show
                                                when={profile.profileId !== state.profile.activeId}
                                                fallback={<span class={styles.badge}>Active</span>}
                                            >
                                                <button class="btn" onclick={() => switchProfile(profile.profileId)}>
                                                    Switch to
                                                </button>
                                            </Show>
                                            <button class="btn" title="Edit" aria-label={`Edit ${profile.name}`} onclick={() => { setError(""); setEditingId(profile.profileId) }}>
                                                <PencilIcon size={16} />
                                            </button>
                                            <button
                                                class="btn danger"
                                                title={profiles().length <= 1 ? "You need at least one profile" : "Delete"}
                                                aria-label={`Delete ${profile.name}`}
                                                disabled={profiles().length <= 1}
                                                onclick={() => handleDelete(profile.profileId, profile.name, Number(profile.films ?? 0))}
                                            >
                                                <Trash2Icon size={16} />
                                            </button>
                                        </div>
                                    }
                                >
                                    <ProfileForm
                                        initial={{ name: profile.name, icon: profile.icon }}
                                        submitLabel="Save"
                                        onCancel={() => setEditingId(null)}
                                        onSubmit={async value => {
                                            if (await run(edit({ profileId: profile.profileId, ...value })))
                                                setEditingId(null)
                                        }}
                                    />
                                </Show>
                            </li>
                        }
                    </For>
                </ul>
            </Suspense>

            <section class={styles.create}>
                <h2>New profile</h2>
                <ProfileForm
                    initial={{ name: "", icon: "film" }}
                    submitLabel="Create"
                    resetOnSubmit
                    onSubmit={async value => void await run(create(value))}
                />
                <div class={styles.suggestions}>
                    <For each={SUGGESTIONS.filter(s => !profiles().some(p => p.name.toLowerCase() === s.name.toLowerCase()))}>
                        {s =>
                            <button class="btn" onclick={async () => void await run(create(s))}>
                                <ProfileIcon name={s.icon} /> {s.name}
                            </button>
                        }
                    </For>
                </div>
            </section>
        </div>
    )
}

type FormProps = {
    initial: { name: string, icon: string }
    submitLabel: string
    resetOnSubmit?: boolean
    onSubmit: (value: { name: string, icon: string }) => Promise<void>
    onCancel?: () => void
}

function ProfileForm(props: FormProps) {
    const [name, setName] = createSignal(props.initial.name)
    const [icon, setIcon] = createSignal(props.initial.icon)
    const [pending, setPending] = createSignal(false)

    return (
        <form
            class={styles.form}
            onSubmit={async e => {
                e.preventDefault()
                setPending(true)
                try {
                    await props.onSubmit({ name: name(), icon: icon() })
                    if (props.resetOnSubmit) setName("")
                }
                finally {
                    setPending(false)
                }
            }}
        >
            <input
                type="text"
                required
                maxLength={40}
                placeholder="Profile name"
                aria-label="Profile name"
                value={name()}
                oninput={e => setName(e.currentTarget.value)}
            />
            <ProfileIconPicker value={icon()} onChange={setIcon} />
            <div class={styles.formBtns}>
                <button class="btn" type="submit" disabled={pending() || !name().trim()}>
                    {props.resetOnSubmit ? <PlusIcon size={16} /> : <CheckIcon size={16} />} {props.submitLabel}
                </button>
                <Show when={props.onCancel}>
                    <button class="btn" type="button" onclick={props.onCancel} disabled={pending()}>
                        <XIcon size={16} /> Cancel
                    </button>
                </Show>
            </div>
        </form>
    )
}
