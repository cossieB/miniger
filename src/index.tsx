/* @refresh reload */
import { render } from "solid-js/web";
import "./styles/index.css"
import { Navigate, Route, Router, type RouteSectionProps } from "@solidjs/router";
import Actors from "./routes/Actors";
import Studios from "./routes/Studios";
import { Movies } from "./routes/Movies";
import Inaccessible from "./routes/Inaccessible";
import Duplicates from "./routes/Duplicates";
import { Home } from "./routes/Home";
import { Costars } from "./routes/Costars";
import { Search } from "./routes/Search";
import { Playlists, PlaylistMovies } from "./routes/Playlists";
import { Profiles } from "./routes/Profiles";
import { Thumbnails } from "./routes/Thumbs";
import Transcode from "./routes/Transcode";
import { getId } from "./utils/getIdFromParam";
import MainWindow from "./layouts/main-window/MainWindow";
import { getProfileActors, getPairings } from "./features/actors/api";
import { VideoPlayer } from "./features/media/components/VideoPlayer";
import { getFilms, getMoviesByCostars, getInaccessible } from "./features/movies";
import { getProfileStudios } from "./features/studios/api";
import { readSession } from "./hooks/useStorage";
import { Convert } from "./layouts/secondary-windows/Convert";
import { DragDrop } from "./layouts/secondary-windows/DragDrop";
import { TagsRoute } from "./routes/Tags";
import { getTags } from "./features/tags/api";
import { Settings } from "./layouts/secondary-windows/Settings";
import { DownloadFfmpeg } from "./layouts/secondary-windows/DownloadFfmpeg";
import { TMDB } from "./layouts/secondary-windows/TMDB";
import { initTheme } from "./features/settings/theme";
import { decodeFilmFilters } from "./features/movies/utils/searchParamsUtils";

initTheme()

render(() => (
    <Router  >
        <Route component={MainWindow}>
            <Route path="/" component={Home} />
            <Route path="/movies">
                <Route
                    path="/"
                    component={() => <Movies fetcher={() => getFilms()} />}
                    preload={() => void getFilms()}
                />
                <Route
                    path="/tags/:tag"
                    component={(props: RouteSectionProps) => <Movies fetcher={() => getFilms({ tags: [decodeURIComponent(props.params.tag!)] })} />}
                    preload={(args) => void getFilms({ tags: [decodeURIComponent(args.params.tag!)] })}
                />
                <Route
                    path="/actors/:actor"
                    component={(props: RouteSectionProps) => <Movies fetcher={() => getFilms({ actorIds: [getId(props.params.actor!, "/movies")] })} />}
                    preload={(args) => void getFilms({ actorIds: [getId(args.params.actor!, "/movies")] })}
                />
                <Route
                    path="/actors/:actor/:costar"
                    component={(props: RouteSectionProps) => <Movies fetcher={() => getMoviesByCostars(props.params.actor!, props.params.costar!)} />}
                    preload={(args) => void getMoviesByCostars(args.params.actor!, args.params.costar!)}
                />
                <Route
                    path="/studios/:studio"
                    component={(props: RouteSectionProps) => <Movies fetcher={() => getFilms({ studioId: getId(props.params.studio!, "/studios") })} />}
                    preload={args => void getFilms({ studioId: getId(args.params.studio!, "/studios") })}
                />
                <Route
                    path="/playlists/:id"
                    component={(props: RouteSectionProps) => <PlaylistMovies id={Number(props.params.id)} />}
                />
                <Route
                    path="/inaccessible"
                    component={Inaccessible}
                    preload={() => void getInaccessible()}
                />
                <Route path="/duplicates" component={Duplicates} />
                <Route
                    path="/search"
                    component={(props: RouteSectionProps) => {
                        return <Movies fetcher={() => getFilms(decodeFilmFilters(new URLSearchParams(props.location.search)))} />
                    }}
                />
            </Route>
            <Route path="/actors" >
                <Route path="/" component={Actors} preload={() => void getProfileActors()} />
                <Route path=":a" component={() => <Navigate href={"/actors"} />} />
            </Route>
            <Route path="/costars">
                <Route
                    path="/"
                    component={() => <Costars fetcher={() => getPairings()} />}
                />
                <Route
                    path="/:actor"
                    component={(props: RouteSectionProps) => <Costars fetcher={() => getPairings(props.params.actor!)} />}
                />
            </Route>
            <Route path="/studios" component={Studios} preload={() => getProfileStudios()} />
            <Route path="/tags" component={TagsRoute} preload={() => getTags()} />
            <Route path="/profiles" component={Profiles} />
            <Route path="/play" component={VideoPlayer} />
            <Route path="/search" component={Search} />
            <Route path="/playlists" component={Playlists} />
        </Route>
        <Route path="/settings" component={Settings} />
        <Route path="/convert" component={Convert} />
        <Route path="/dragdrop" component={DragDrop} />
        <Route path="/splash" component={Splash} />
        <Route path="/thumbs" component={Thumbnails} />
        <Route path="/transcode" component={Transcode} />
        <Route path="/ffmpeg_version" component={DownloadFfmpeg} />
        <Route path="/tmdb" component={TMDB} />

        {/* Redirects */}
        <Route path="/movies/playlists" component={() => <Navigate href="/playlists" />} />
        <Route path="/movies/actors" component={() => <Navigate href="/actors" />} />
        <Route path="/movies/studios" component={() => <Navigate href="/studios" />} />
        <Route path={"/movies/tags"} component={() => <Navigate href="/tags" />} />
    </Router>
), document.getElementById("root") as HTMLElement);


function Splash() {
    readSession()
    return (
        <main class="splash-screen flexCenter">
            <img src="/tauri.svg" />
        </main>
    )
}
