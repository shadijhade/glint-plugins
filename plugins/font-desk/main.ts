// Font Desk: vector thumbnails, live interactive specimens, glyph maps, font comparison, audits, and family sorting.

import { plugin } from "glint";
import { compareFonts, specimenPoster } from "./pages/compare.ts";
import { fontDeskPlace, searchFonts } from "./pages/desk.ts";
import { auditAndCss, organizeFonts } from "./pages/organize.ts";
import { fontPreview } from "./pages/preview.ts";
import {
    familyColumn,
    fontBadges,
    fontThumbnail,
    glyphsColumn,
    licenseColumn,
    styleColumn,
    variableColumn,
    weightColumn,
} from "./pages/thumbnails.ts";

export default plugin({
    previews: {
        preview: fontPreview,
    },
    thumbnails: {
        thumbnail: fontThumbnail,
    },
    columns: {
        family: familyColumn,
        style: styleColumn,
        weight: weightColumn,
        glyphs: glyphsColumn,
        license: licenseColumn,
        variable: variableColumn,
    },
    marks: {
        badges: fontBadges,
    },
    commands: {
        compare: compareFonts,
        poster: specimenPoster,
        audit: auditAndCss,
        organize: organizeFonts,
    },
    places: {
        desk: fontDeskPlace,
    },
    search: {
        fonts: searchFonts,
    },
});
