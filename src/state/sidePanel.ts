import { createUniqueId } from "solid-js";
import { createStore } from "solid-js/store";
import shuffleArray from "~/lib/shuffleArray";
import type { SidepanelFile, PlaylistFile, ExtraProps } from "~/state";

const unselected = <T extends ExtraProps>(file: T): T => ({ ...file, isSelected: false, selectedLast: false })

const [sidePanel, setSidepanel] = createStore({
    list: [] as SidepanelFile[],
    selections: {
        lastSelection: -1,
        all: new Set<number>(),
        add: (i: number) => {
            if (i < 0 || i >= sidePanel.list.length) return
            sidePanel.setField(i, "isSelected", true)
            sidePanel.selections.all.add(i);
            sidePanel.selections.setLastSelection(i)
        },
        set: (i: number) => {
            sidePanel.selections.all.forEach(num => {
                sidePanel.setField(num, "isSelected", false)
            })
            sidePanel.selections.all.clear();
            sidePanel.setField(i, "isSelected", true)
            sidePanel.selections.all.add(i);
            sidePanel.selections.setLastSelection(i)
        },
        deleteSelections: () => {
            sidePanel.selections.setLastSelection(-1)
            setSidepanel(prev => ({
                list: prev.list.filter((_, i) => !sidePanel.selections.all.has(i)),
            }))
            sidePanel.selections.all.clear()
        },
        clearSelections: () => {
            sidePanel.selections.all.forEach(num => {
                sidePanel.setField(num, "isSelected", false)
            })
            sidePanel.selections.all.clear();
            sidePanel.selections.setLastSelection(-1)
        },
        setLastSelection: (i: number) => {
            const last = sidePanel.selections.lastSelection
            setSidepanel('selections', 'lastSelection', i);
            if (last > -1 && last < sidePanel.list.length)
                setSidepanel('list', last, 'selectedLast', false)
            if (i > -1 && i < sidePanel.list.length)
                setSidepanel('list', i, 'selectedLast', true)
        },
        unselect: (i: number) => {
            sidePanel.selections.all.delete(i)
            sidePanel.setField(i, 'isSelected', false);
        },
        /**
         * Forget every selection. `all` holds list *indices*, so it has to be reset whenever the
         * list is replaced or reordered, otherwise Delete would hit whichever rows moved into those slots.
         */
        reset: () => {
            sidePanel.selections.all.clear()
            setSidepanel('selections', 'lastSelection', -1)
        },
        getAll: () => {
            return Array.from(sidePanel.selections.all)
                .map(i => sidePanel.list[i])
                .filter((file): file is SidepanelFile => file !== undefined)
        }
    },

    lastDraggedOver: -1,
    width: 300,
    push: (items: PlaylistFile[]) => {
        setSidepanel('list', prev => [...prev, ...items.map(x => ({
            ...x,
            cantPlay: false,
            isSelected: false,
            selectedLast: false,
            lastDraggedOver: false,
            rowId: x.rowId ?? createUniqueId()
        }))]);
    },
    insertAt(index: number, items: PlaylistFile[],) {
        sidePanel.selections.reset()
        // a negative index (nothing was hovered) means "append"; toSpliced would count from the end
        setSidepanel('list', prev => prev.map(unselected).toSpliced(index < 0 ? prev.length : index, 0, ...items.map(x => ({
            ...x,
            cantPlay: false,
            isSelected: false,
            selectedLast: false,
            lastDraggedOver: false,
            rowId: x.rowId ?? createUniqueId()
        }))));
    },
    clear: () => {
        sidePanel.selections.reset()
        setSidepanel('list', [])
    },
    shuffle: () => {
        sidePanel.selections.reset()
        setSidepanel('list', prev => shuffleArray(prev).map(unselected))
    },
    setFiles: (files: PlaylistFile[]) => {
        sidePanel.selections.reset()
        setSidepanel('list', files.map(x => ({
            ...x,
            cantPlay: false,
            isSelected: false,
            selectedLast: false,
            lastDraggedOver: false,
            rowId: x.rowId ?? createUniqueId()
        })))
    },
    /** Points every entry for a file that has been moved at where it is now. */
    renamePath: (from: string, to: string) => {
        setSidepanel('list', file => file.path === from, { path: to, cantPlay: false })
    },
    setLastDraggedOver: (i: number) => {
        const last = sidePanel.lastDraggedOver;
        if (last > -1 && last < sidePanel.list.length)
            setSidepanel('list', last, 'lastDraggedOver', false)
        if (i > -1 && i < sidePanel.list.length)
            setSidepanel('list', i, 'lastDraggedOver', true)
        setSidepanel('lastDraggedOver', i);
    },
    setWidth: (width: number) => {
        setSidepanel('width', width)
    },
    markDirty: (rowId: string) => {
        const i = sidePanel.list.findIndex(p => p.rowId === rowId)
        if (i < 0) return
        setSidepanel('list', i, prev => ({
            ...prev, cantPlay: true
        }))
    },
    setField: <T extends keyof ExtraProps>(i: number, field: T, value: ExtraProps[T]) => {
        setSidepanel('list', i, field, value)
    },
})

export {sidePanel}