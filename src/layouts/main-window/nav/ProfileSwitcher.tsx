import { A, useLocation, useNavigate } from "@solidjs/router";
import { CheckIcon, ChevronDownIcon, SettingsIcon } from "lucide-solid";
import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { ProfileIcon } from "~/features/profiles/components/ProfileIcon";
import { switchProfile } from "~/features/profiles/api";
import { state } from "~/state";
import styles from "~/layouts/main-window/MainWindow.module.css"

/** Sits on top of the sidebar: shows the active profile and lets the user pick another one. */
export function ProfileSwitcher() {
    let root!: HTMLDivElement
    const [isOpen, setIsOpen] = createSignal(false)
    const navigate = useNavigate()
    const location = useLocation()

    async function choose(profileId: number) {
        setIsOpen(false)
        if (profileId === state.profile.activeId) return
        await switchProfile(profileId)
        // a tag / actor / studio page of the old profile doesn't mean anything in the new one
        if (/^\/movies\/(tags|actors|studios|search)/.test(location.pathname))
            navigate("/movies")
    }

    const onClickAway = (e: Event) => {
        if (!root.contains(e.target as Node)) setIsOpen(false)
    }
    onMount(() => {
        document.body.addEventListener("click", onClickAway)
        document.body.addEventListener("contextmenu", onClickAway)
    })
    onCleanup(() => {
        document.body.removeEventListener("click", onClickAway)
        document.body.removeEventListener("contextmenu", onClickAway)
    })

    return (
        <div
            ref={root}
            class={styles.profileSwitcher}
            onkeydown={e => e.key === "Escape" && setIsOpen(false)}
        >
            <button
                type="button"
                title="Switch profile"
                aria-haspopup="listbox"
                aria-expanded={isOpen()}
                onclick={() => setIsOpen(p => !p)}
            >
                <ProfileIcon name={state.profile.active()?.icon ?? ""} />
                <span>{state.profile.active()?.name ?? "Profile"}</span>
                <ChevronDownIcon class={styles.chevron} classList={{ [styles.flipped]: isOpen() }} size={14} />
            </button>
            
                <ul role="listbox" aria-label="Profiles" classList={{[styles.expanded]: isOpen()}}>
                    <For each={state.profile.list}>
                        {profile =>
                            <li
                                role="option"
                                aria-selected={profile.profileId === state.profile.activeId}
                            >
                                <button type="button" onclick={() => choose(profile.profileId)}>
                                    <ProfileIcon name={profile.icon} />
                                    <span>{profile.name}</span>
                                    <Show when={profile.profileId === state.profile.activeId}>
                                        <CheckIcon size={14} />
                                    </Show>
                                </button>
                            </li>
                        }
                    </For>
                    <li class={styles.manage}>
                        <A href="/profiles" onclick={() => setIsOpen(false)}>
                            <SettingsIcon size={16} />
                            <span>Manage profiles</span>
                        </A>
                    </li>
                </ul>            
        </div>
    )
}
