import styles from "./PathLabel.module.css"

/** Splits a path into its parent and its own name; trailing separators (like in "D:\") don't count. */
export function splitPath(path: string) {
    const trimmed = path.replace(/[\\/]+$/, "")
    const cut = Math.max(trimmed.lastIndexOf("\\"), trimmed.lastIndexOf("/")) + 1
    return cut > 0 && cut < trimmed.length
        ? { dir: trimmed.slice(0, cut), name: trimmed.slice(cut) }
        : { dir: "", name: path }
}

export function PathLabel(props: { path: string }) {
    const parts = () => splitPath(props.path)
    return (
        <span class={styles.path} title={props.path}>
            <span class={styles.dir}>{parts().dir}</span>
            <span class={styles.name}>{parts().name}</span>
        </span>
    )
}
