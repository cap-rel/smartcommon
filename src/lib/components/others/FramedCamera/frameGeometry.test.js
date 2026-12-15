import { describe, it, expect } from "vitest";

import { computeFrame, frameToSource, fitSize } from "./frameGeometry";

describe("computeFrame", () => {
    it("fits a portrait frame by height in a wide stage", () => {
        const f = computeFrame({ width: 1000, height: 500 }, 0.5, 0.1);
        // pad = 50, available 900 x 400 -> width = min(900, 400 * 0.5) = 200
        expect(f).toEqual({ x: 400, y: 50, width: 200, height: 400 });
    });

    it("fits a landscape frame by width in a tall stage", () => {
        const f = computeFrame({ width: 400, height: 800 }, 2, 0.1);
        // pad = 40, available 320 x 720 -> width 320, height 160
        expect(f).toEqual({ x: 40, y: 320, width: 320, height: 160 });
    });

    it("returns null while the stage has no size", () => {
        expect(computeFrame({ width: 0, height: 0 }, 1, 0.1)).toBeNull();
        expect(computeFrame(null, 1, 0.1)).toBeNull();
        expect(computeFrame({ width: 10, height: 10 }, 0, 0.1)).toBeNull();
    });
});

describe("frameToSource", () => {
    it("maps 1:1 when the video has the stage size", () => {
        const r = frameToSource({ x: 10, y: 20, width: 100, height: 50 }, { width: 400, height: 300 }, { width: 400, height: 300 }, 0);
        expect(r).toEqual({ x: 10, y: 20, width: 100, height: 50 });
    });

    it("undoes the cover scaling and the cut overflow", () => {
        // 1920x1080 video in a 360x640 portrait stage: scale = 640/1080,
        // displayed width 1137.8, offsetX = -388.9
        const stage = { width: 360, height: 640 };
        const source = { width: 1920, height: 1080 };
        const r = frameToSource({ x: 0, y: 0, width: 360, height: 640 }, stage, source, 0);
        const scale = 640 / 1080;
        const offsetX = (360 - 1920 * scale) / 2;
        expect(r.y).toBe(0);
        expect(r.height).toBe(1080);
        expect(r.x).toBe(Math.round(-offsetX / scale));
        expect(r.width).toBe(Math.round((360 - offsetX) / scale) - r.x);
    });

    it("grows the crop by the margin on every side", () => {
        const r = frameToSource({ x: 100, y: 100, width: 100, height: 200 }, { width: 400, height: 400 }, { width: 400, height: 400 }, 0.1);
        expect(r).toEqual({ x: 90, y: 80, width: 120, height: 240 });
    });

    it("clamps the margin to the image", () => {
        const r = frameToSource({ x: 0, y: 0, width: 400, height: 400 }, { width: 400, height: 400 }, { width: 800, height: 800 }, 0.2);
        expect(r).toEqual({ x: 0, y: 0, width: 800, height: 800 });
    });

    it("returns null when a size is missing", () => {
        expect(frameToSource(null, { width: 1, height: 1 }, { width: 1, height: 1 }, 0)).toBeNull();
        expect(frameToSource({ x: 0, y: 0, width: 1, height: 1 }, { width: 1, height: 1 }, { width: 0, height: 0 }, 0)).toBeNull();
    });
});

describe("fitSize", () => {
    it("keeps a crop already small enough", () => {
        expect(fitSize({ width: 800, height: 600 }, 2400)).toEqual({ width: 800, height: 600 });
    });

    it("caps the longer side and keeps the ratio", () => {
        expect(fitSize({ width: 1500, height: 3000 }, 2400)).toEqual({ width: 1200, height: 2400 });
    });
});
