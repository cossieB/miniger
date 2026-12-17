import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { state } from "~/state";
import { BellIcon, CircleAlertIcon, InfoIcon, LoaderCircleIcon, TriangleAlertIcon, XIcon } from "lucide-solid";
import { BOTTOM_BAR_HEIGHT } from "~/constants";
import type { Notification } from "~/state/status";
import styles from "./Notifications.module.css"
import layout from "~/layouts/main-window/MainWindow.module.css"
import clickOutside from "~/lib/clickOutside";
false && clickOutside

const icons = { info: InfoIcon, warning: TriangleAlertIcon, error: CircleAlertIcon }

export function BottomBar() {
    const [open, setOpen] = createSignal(false)
    const newestFirst = () => [...state.status.items].reverse()
    const toasts = () => state.status.items.filter(n => n.toast).slice(-3)

    onMount(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return
            setOpen(false)
            state.status.hideAll()
        }
        window.addEventListener("keydown", onKey)
        onCleanup(() => window.removeEventListener("keydown", onKey))
    })

    return (
        <div class={layout.bottombar} style={{ height: BOTTOM_BAR_HEIGHT + "px" }}>
            <div class={styles.busy} role="status">
                <Show when={state.status.busy}>
                    <LoaderCircleIcon size={14} class={styles.spinner} />
                    <span>{state.status.busy}</span>
                </Show>
            </div>
            <button
                type="button"
                class={styles.bell}
                aria-expanded={open()}
                aria-label={`Notifications (${state.status.items.length})`}
                onClick={() => {
                    state.status.hideAll()
                    setOpen(o => !o)
                }}
            >
                <BellIcon size={14} />
                <Show when={state.status.items.length}>{state.status.items.length}</Show>
            </button>

            <div
                use:clickOutside={() => setOpen(false)} 
                class={styles.stack} style={{ bottom: BOTTOM_BAR_HEIGHT + 8 + "px" }}
                >
                <Show
                    when={open()}
                    fallback={
                        <For each={toasts()}>
                            {n => <Card item={n} close={() => state.status.dismiss(n.id)} />}
                        </For>
                    }
                >
                    <section class={styles.center} aria-label="Notifications">
                        <header>
                            <span>{state.status.items.length ? "Notifications" : "No new notifications"}</span>
                            <button type="button" onClick={() => state.status.dismissAll()}>Clear all</button>
                            <button type="button" aria-label="Close notifications" onClick={() => setOpen(false)}>
                                <XIcon size={14} />
                            </button>
                        </header>
                        <For each={newestFirst()}>
                            {n => <Card item={n} close={() => state.status.dismiss(n.id)} />}
                        </For>
                    </section>
                </Show>
            </div>
        </div>
    );
}

function Card(props: { item: Notification, close(): void }) {
    const Icon = icons[props.item.severity]
    return (
        <div class={`${styles.card} ${styles[props.item.severity]}`} role={props.item.severity === "error" ? "alert" : "status"}>
            <Icon size={16} />
            <p>{props.item.message}</p>
            <button type="button" aria-label="Dismiss" onClick={props.close}>
                <XIcon size={14} />
            </button>
        </div>
    )
}
