import { A, useLocation, useNavigate } from "@solidjs/router"
import { type Accessor, For, Show, createMemo } from "solid-js"
import titleCase from "../../lib/titleCase"
import { deco } from "~/utils/encodeDecode"
import { ChevronRightIcon, HouseIcon } from "lucide-solid"
import styles from "~/layouts/main-window/MainWindow.module.css"
import { state } from "~/state"

export function Breadcrumbs() {
    const location = useLocation()
    const navigate = useNavigate()
    const segments = createMemo(() => {
        if (location.pathname === "/")
            return []
        return location.pathname.split("/")
    })
    
    return (
        <ol class={styles.breadcrumb} >
            <li>
                <HouseIcon onclick={() => navigate("/")} />
            </li>
            <For each={segments()}>
                {(segment, i) => <Crumb segment={segment} i={i} segments={segments}/>}
            </For>
        </ol>
    )
}

type P = {
    segments: Accessor<string[]>
    segment: string,
    i: Accessor<number>
}

function Crumb(props: P) {
    const segment = deco(props.segment)
    const decoded = typeof segment === "string" ? segment : segment.display;
    // "/movies" is the library of whichever profile is active
    const display = () => props.i() === 1 && decoded.toLowerCase() === "movies"
        ? state.profile.active()?.name ?? decoded
        : decoded
    
    return (
        <>
            <li>
                <A href={props.segments().slice(0, props.i() + 1).join("/")} >
                    {titleCase(display())}
                </A>
            </li>
            <Show when={props.i() < props.segments().length - 1}>
                <ChevronRightIcon />
            </Show>
        </>
    )
}
