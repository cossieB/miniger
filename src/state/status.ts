import { createStore } from "solid-js/store";

export const [status, setStatus] = createStore({    
        message: "",
        timerId: -1,
        setStatus: (newStatus: string, autoFade = false) => {
            clearTimeout(status.timerId)
            let timerId = -1
            if (autoFade)
                timerId = setTimeout(() => {
                    setStatus('message', "")
                }, 5000)
            setStatus({
                ...status,
                message: newStatus,
                timerId
            })
        },
        clear: () => {
            clearTimeout(status.timerId)   // otherwise an old fade timer wipes whatever message comes next
            setStatus({
                message: "",
                timerId: -1,
            })
        }
    
})