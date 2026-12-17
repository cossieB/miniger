import { useCellContext } from "~/utils/createTable"
import styles from "./Cells.module.css"
import { TABLE_CELL_HEIGHT } from "~/constants"
import { StarRating } from "../StarRating"

export function StarRatingCell(props: {onChange(rating: number | null): void}) {
    const cell = useCellContext<number | null | undefined>()
    return (
        <div
            class={styles.cellWrapper}
            style={{
                width: `${cell.column.getSize()}px`,
                height: `${TABLE_CELL_HEIGHT}px`
            }}
        >
            <StarRating
                onChange={props.onChange}
                value={cell.getValue()}
            />
        </div>
    )
}