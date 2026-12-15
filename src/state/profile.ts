import { createStore } from "solid-js/store";
import type { TProfile } from "~/datatypes";

const [profile, setProfile] = createStore({
    /** Every profile, in display order. */
    list: [] as TProfile[],
    /** Profile whose library is currently shown. */
    activeId: 1,
    /** True once profiles have been read from the database. */
    loaded: false,
    active: () => profile.list.find(p => p.profileId === profile.activeId),
    /** The profile new files land in when a folder has no explicit profile. */
    fallbackId: () => profile.list[0]?.profileId ?? profile.activeId,
    setList: (list: TProfile[]) => {
        setProfile('list', list)
    },
    setActiveId: (activeId: number) => {
        setProfile('activeId', activeId)
    },
    setLoaded: (loaded: boolean) => {
        setProfile('loaded', loaded)
    },
})

export { profile }
