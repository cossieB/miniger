import type { TActor } from "./datatypes";

export type MovieData = {
    tags: string[];
    actors: TActor[];
    metadata: {
        streams: ({
            codec_name: string;
            codec_type: "video";
            width: number;
            height: number;
        } | {
            codec_name: string;
            codec_type: "audio";
            width: null;
            height: null;
        })[];
        format: {
            duration: string;
            size: string;
            bit_rate: string;
        };
    } | null;
    title: string;
    rating: number | null;
    releaseDate: string | null;
    path: string;
    dateAdded: string;
    filmId: number;
    studioId: number | null;
    studioName: string | null;
}[]

export type MovieTableData = NonNullable<MovieData>[number]

export enum ImgSubfolder {
    Actors = "actors",
    Posters = "posters",
    Thumbs = "thumbs"
}