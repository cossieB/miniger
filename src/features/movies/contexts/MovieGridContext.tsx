import { ReactiveSet } from "@solid-primitives/set";
import { createVirtualizer, Virtualizer } from "@tanstack/solid-virtual";
import { createContext, createEffect, createMemo, createSignal, on, type Accessor, type JSXElement, type Setter } from "solid-js";
import { POSTER_HEIGHT, posterWidth } from "~/constants";
import { useMoviesContextMenu } from "~/features/movies/hooks/useMoviesContextMenu";
import { state } from "~/state";
import { preferences } from "~/state/preferences";
import { useMovieDataContext } from "../hooks/useMovieDataContext";

export const MovieGridContext = createContext<MovieGridContext>()

export function MovieGridProvider(props: { children: JSXElement }) {
    const {data} = useMovieDataContext()
    const selections = new ReactiveSet<number>()
    // selections are indices into data(), so they mean something else once the list changes
    // (delete, move, sort, filter, search, profile switch)
    createEffect(on(data, () => selections.clear(), { defer: true }))

    const { contextMenu, setContextMenu, } = useMoviesContextMenu()

    const [_parentRef, setParentRef] = createSignal<HTMLDivElement | null>(null);
    // the size of a poster is chosen in the settings
    const cellHeight = () => POSTER_HEIGHT[preferences.posterSize]
    const cellWidth = () => posterWidth(cellHeight())
    // at least one, so a poster wider than the panel doesn't divide by zero
    const columns = () => Math.max(1, Math.floor((state.mainPanel.width() - 50) / cellWidth()))

    const rowCount = createMemo(() => Math.ceil(data().length / columns()));

    const rowVirtualizer = createMemo(() => {
        // read here, so a new size makes a new virtualizer
        const height = cellHeight()
        return createVirtualizer({
            count: rowCount(),
            getScrollElement: () => document.getElementById("mg") as HTMLDivElement,
            estimateSize: () => height,
            overscan: 5,
            gap: 8,
        })
    });


    return (
        <MovieGridContext.Provider
            value={{
                rowVirtualizer,
                setParentRef,
                contextMenu,
                setContextMenu,
                columns,
                cellWidth,
                selections,
            }}>
            {props.children}
        </MovieGridContext.Provider>
    )
}

export type MovieGridContext = {
    rowVirtualizer: Accessor<Virtualizer<HTMLDivElement, Element>>,
    setParentRef: Setter<HTMLDivElement | null>
    contextMenu: ReturnType<typeof useMoviesContextMenu>['contextMenu']
    setContextMenu: ReturnType<typeof useMoviesContextMenu>['setContextMenu']
    columns: () => number
    cellWidth: () => number
    selections: ReactiveSet<number>

}