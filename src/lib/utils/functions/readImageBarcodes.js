import { createLogger } from "./consoleLogs";

const log = createLogger("readImageBarcodes");

// Formats looked for on a photo, as zxing-wasm names them
export const IMAGE_BARCODE_FORMATS = Object.freeze(["EAN13", "EAN8", "UPCA", "UPCE", "Code128", "ITF", "DataMatrix", "QRCode"]);

// zxing-wasm name <-> name of the browser's BarcodeDetector
const NATIVE_NAMES = Object.freeze({
    EAN13: "ean_13",
    EAN8: "ean_8",
    UPCA: "upc_a",
    UPCE: "upc_e",
    Code128: "code_128",
    ITF: "itf",
    DataMatrix: "data_matrix",
    QRCode: "qr_code",
});
const FROM_NATIVE = Object.freeze(Object.fromEntries(Object.entries(NATIVE_NAMES).map(([zxing, native]) => [native, zxing])));

let wasmUrl = null;
let zxingPromise = null;

/**
 * URL of zxing-wasm's reader binary, as the app's bundler serves it:
 *
 *   import zxingWasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";
 *   setBarcodeWasmUrl(zxingWasmUrl);
 *
 * Served by the app, it is cached with it and works offline. Without it,
 * zxing-wasm fetches the binary from its CDN.
 *
 * @param {string|null} url
 */
export const setBarcodeWasmUrl = (url) => {
    wasmUrl = url || null;
    zxingPromise = null;
};

const loadZxing = () => {
    if (!zxingPromise) {
        zxingPromise = import("zxing-wasm/reader")
            .then((mod) => {
                if (wasmUrl) {
                    mod.prepareZXingModule({
                        overrides: { locateFile: (path, prefix) => (path.endsWith(".wasm") ? wasmUrl : prefix + path) },
                    });
                } else {
                    log.warning("no wasm URL set (setBarcodeWasmUrl): zxing-wasm loads it from its CDN, which fails offline");
                }
                return mod;
            })
            .catch((err) => {
                zxingPromise = null;
                throw err;
            });
    }
    return zxingPromise;
};

const unique = (codes) => {
    const seen = new Set();
    return codes.filter((code) => {
        const key = `${code.format}:${code.text}`;
        if (seen.has(key)) {
            return false;
        }
        seen.add(key);
        return true;
    });
};

// The phone's own detector (Android, macOS), or null when there is none
const readNative = async (image, formats) => {
    const Detector = globalThis.BarcodeDetector;
    if (typeof Detector === "undefined") {
        return null;
    }
    let bitmap = null;
    try {
        const supported = await Detector.getSupportedFormats();
        const wanted = formats.map((name) => NATIVE_NAMES[name]).filter((name) => name && supported.includes(name));
        if (wanted.length === 0) {
            return null;
        }
        bitmap = await createImageBitmap(image);
        const found = await new Detector({ formats: wanted }).detect(bitmap);
        return found.map((code) => ({ text: code.rawValue, format: FROM_NATIVE[code.format] ?? code.format, source: "native" }));
    } catch (err) {
        log.warning("native barcode detection failed, zxing-wasm used instead", err);
        return null;
    } finally {
        bitmap?.close?.();
    }
};

/**
 * Barcodes found on a still image (a photo of a label): the phone's own
 * detector when it has one and finds something, zxing-wasm otherwise.
 * Never throws: a failure is logged and gives an empty list.
 *
 * @param {Blob|ImageData} image
 * @param {object}   [options]
 * @param {string[]} [options.formats]  zxing-wasm format names, IMAGE_BARCODE_FORMATS by default
 * @return {Promise<Array<{text:string, format:string, source:"native"|"zxing"}>>}
 */
export const readImageBarcodes = async (image, { formats = IMAGE_BARCODE_FORMATS } = {}) => {
    if (!image) {
        log.warning("no image to read");
        return [];
    }
    const native = await readNative(image, formats);
    if (native && native.length > 0) {
        return unique(native);
    }

    let mod;
    try {
        mod = await loadZxing();
    } catch (err) {
        log.error("zxing-wasm could not be loaded", err);
        return [];
    }
    try {
        const results = await mod.readBarcodes(image, { formats: [...formats], maxNumberOfSymbols: 8, tryHarder: true });
        return unique(results
            .filter((result) => result.isValid !== false && result.text)
            .map((result) => ({ text: result.text, format: result.format, source: "zxing" })));
    } catch (err) {
        log.error("barcode reading failed", err);
        return [];
    }
};
