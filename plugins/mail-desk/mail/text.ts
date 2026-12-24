// What a message says: its text with the pictures in it, and what its sender would have a mail program fetch.

import { readHtml } from "../html/read.ts";
import { type Node, treeOf } from "../html/tree.ts";
import type { Block } from "../text/blocks.ts";
import { readPlain } from "../text/plain.ts";
import { isPicture } from "./files.ts";
import { type Attachment, type Body, comparable, type Message } from "./message.ts";

export interface Text {
    readonly blocks: readonly Block[];
    /** How many of its pictures are on the web and not in the message. */
    readonly webPictures: number;
    /** The picture in the message that the text means by this source. */
    readonly pictureAt: (source: string) => Attachment | undefined;
}

export function textOf({ bodies, attachments }: Message): Text {
    const pictures = new Map(
        attachments.filter(isPicture).flatMap((file) => file.sources.map((source) => [comparable(source), file])),
    );
    const pictureAt = (source: string) => pictures.get(comparable(source));
    const texts = bodies.map((body) => read(body, (source) => pictureAt(source) !== undefined));
    return {
        blocks: texts.flatMap(({ blocks }) => blocks),
        webPictures: texts.reduce((sum, { webPictures }) => sum + webPictures, 0),
        pictureAt,
    };
}

function read({ html, plain = "" }: Body, isInside: (source: string) => boolean): Omit<Text, "pictureAt"> {
    const tree = html === undefined ? [] : treeOf(html);
    const blocks = readHtml(tree, isInside);
    const saysNothing = blocks.every(({ kind }) => kind === "line");
    return { blocks: saysNothing ? readPlain(plain) : blocks, webPictures: webPicturesIn(tree) };
}

/** They are counted wherever they are: those that only tell the sender who reads are hidden. */
const webPicturesIn = (nodes: readonly Node[]): number =>
    nodes.reduce((count, node) => {
        if (typeof node === "string") return count;
        const source = node.attributes.get(node.name === "img" ? "src" : "background") ?? "";
        return count + (/^\s*(https?:)?\/\//i.test(source) ? 1 : 0) + webPicturesIn(node.children);
    }, 0);
