import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const zxing = vi.hoisted(() => ({
    readBarcodes: vi.fn(),
    prepareZXingModule: vi.fn(),
}));
vi.mock("zxing-wasm/reader", () => zxing);

import { readImageBarcodes, setBarcodeWasmUrl, IMAGE_BARCODE_FORMATS } from "./readImageBarcodes";

const image = new Blob(["jpeg"], { type: "image/jpeg" });

describe("readImageBarcodes", () => {
    let originalDetector;
    let originalBitmap;

    beforeEach(() => {
        zxing.readBarcodes.mockReset();
        zxing.prepareZXingModule.mockReset();
        originalDetector = globalThis.BarcodeDetector;
        originalBitmap = globalThis.createImageBitmap;
        delete globalThis.BarcodeDetector;
        setBarcodeWasmUrl("/assets/zxing_reader.wasm");
    });

    afterEach(() => {
        globalThis.BarcodeDetector = originalDetector;
        globalThis.createImageBitmap = originalBitmap;
    });

    it("reads with zxing-wasm when the browser has no detector, and serves the wasm from the app", async () => {
        zxing.readBarcodes.mockResolvedValue([
            { text: "2600018028195", format: "EAN13", isValid: true },
            { text: "2600018028195", format: "EAN13", isValid: true },
            { text: "broken", format: "EAN13", isValid: false },
        ]);
        const codes = await readImageBarcodes(image);
        expect(codes).toEqual([{ text: "2600018028195", format: "EAN13", source: "zxing" }]);
        expect(zxing.readBarcodes).toHaveBeenCalledWith(image, expect.objectContaining({ formats: [...IMAGE_BARCODE_FORMATS] }));

        const { locateFile } = zxing.prepareZXingModule.mock.calls[0][0].overrides;
        expect(locateFile("zxing_reader.wasm", "https://cdn/")).toBe("/assets/zxing_reader.wasm");
        expect(locateFile("other.js", "https://cdn/")).toBe("https://cdn/other.js");
    });

    it("prefers the phone's own detector when it finds something", async () => {
        const close = vi.fn();
        globalThis.createImageBitmap = vi.fn().mockResolvedValue({ close });
        const detect = vi.fn().mockResolvedValue([{ rawValue: "3531937399006", format: "ean_13" }]);
        globalThis.BarcodeDetector = class {
            static getSupportedFormats() { return Promise.resolve(["ean_13", "qr_code"]); }
            constructor(options) { this.options = options; }
            detect(bitmap) { return detect(bitmap, this.options); }
        };

        const codes = await readImageBarcodes(image);
        expect(codes).toEqual([{ text: "3531937399006", format: "EAN13", source: "native" }]);
        expect(detect.mock.calls[0][1]).toEqual({ formats: ["ean_13", "qr_code"] });
        expect(close).toHaveBeenCalled();
        expect(zxing.readBarcodes).not.toHaveBeenCalled();
    });

    it("falls back on zxing-wasm when the phone's detector finds nothing", async () => {
        globalThis.createImageBitmap = vi.fn().mockResolvedValue({ close: vi.fn() });
        globalThis.BarcodeDetector = class {
            static getSupportedFormats() { return Promise.resolve(["ean_13"]); }
            detect() { return Promise.resolve([]); }
        };
        zxing.readBarcodes.mockResolvedValue([{ text: "2398603015063", format: "EAN13", isValid: true }]);
        expect(await readImageBarcodes(image)).toEqual([{ text: "2398603015063", format: "EAN13", source: "zxing" }]);
    });

    it("gives an empty list instead of throwing", async () => {
        zxing.readBarcodes.mockRejectedValue(new Error("bad image"));
        expect(await readImageBarcodes(image)).toEqual([]);
        expect(await readImageBarcodes(null)).toEqual([]);
    });
});
