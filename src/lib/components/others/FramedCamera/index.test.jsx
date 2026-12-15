import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";

import { FramedCamera } from "./index";
import { DEFAULT_LABELS, DEFAULT_VIDEO_CONSTRAINTS } from "./props";

const STAGE = { width: 400, height: 600 };
const VIDEO = { width: 800, height: 1200 };

describe("FramedCamera", () => {
    let track;
    let getUserMedia;
    let drawImage;
    let originals;

    beforeEach(() => {
        track = { stop: vi.fn() };
        getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [track] });
        originals = {
            mediaDevices: navigator.mediaDevices,
            play: HTMLMediaElement.prototype.play,
            rect: HTMLElement.prototype.getBoundingClientRect,
            getContext: HTMLCanvasElement.prototype.getContext,
            toBlob: HTMLCanvasElement.prototype.toBlob,
            ResizeObserver: globalThis.ResizeObserver,
            srcObject: Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "srcObject"),
        };
        // The test DOM only takes a real MediaStream: keep the fake one as is
        Object.defineProperty(HTMLMediaElement.prototype, "srcObject", {
            configurable: true,
            get() { return this._fakeSrcObject ?? null; },
            set(v) { this._fakeSrcObject = v; },
        });
        Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
        HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
        HTMLElement.prototype.getBoundingClientRect = function getRect() {
            return this.hasAttribute("data-framed-camera-stage")
                ? { x: 0, y: 0, top: 0, left: 0, right: STAGE.width, bottom: STAGE.height, ...STAGE }
                : { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 };
        };
        drawImage = vi.fn();
        HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage }));
        HTMLCanvasElement.prototype.toBlob = function toBlob(cb, type) {
            cb(new Blob(["jpeg"], { type }));
        };
        delete globalThis.ResizeObserver;
    });

    afterEach(() => {
        Object.defineProperty(navigator, "mediaDevices", { value: originals.mediaDevices, configurable: true });
        HTMLMediaElement.prototype.play = originals.play;
        HTMLElement.prototype.getBoundingClientRect = originals.rect;
        HTMLCanvasElement.prototype.getContext = originals.getContext;
        HTMLCanvasElement.prototype.toBlob = originals.toBlob;
        globalThis.ResizeObserver = originals.ResizeObserver;
        if (originals.srcObject) {
            Object.defineProperty(HTMLMediaElement.prototype, "srcObject", originals.srcObject);
        } else {
            delete HTMLMediaElement.prototype.srcObject;
        }
    });

    const startVideo = (container) => {
        const video = container.querySelector("video");
        Object.defineProperty(video, "videoWidth", { value: VIDEO.width, configurable: true });
        Object.defineProperty(video, "videoHeight", { value: VIDEO.height, configurable: true });
        fireEvent(video, new Event("loadedmetadata"));
        return video;
    };

    it("renders nothing and opens no camera when closed", () => {
        const { container } = render(<FramedCamera open={false} onCapture={vi.fn()} onClose={vi.fn()} />);
        expect(container.firstChild).toBeNull();
        expect(getUserMedia).not.toHaveBeenCalled();
    });

    it("opens the rear camera and stops it on unmount", async () => {
        const { container, unmount } = render(<FramedCamera open onCapture={vi.fn()} onClose={vi.fn()} />);
        await waitFor(() => expect(container.querySelector("video").srcObject).toBeTruthy());
        expect(getUserMedia).toHaveBeenCalledWith({ video: DEFAULT_VIDEO_CONSTRAINTS, audio: false });
        unmount();
        expect(track.stop).toHaveBeenCalled();
    });

    it("draws a portrait frame, and a landscape one after rotation", async () => {
        const { container } = render(<FramedCamera open onCapture={vi.fn()} onClose={vi.fn()} />);
        const frame = () => container.querySelector("[data-framed-camera-frame]");
        await waitFor(() => expect(frame()).toBeTruthy());
        expect(parseFloat(frame().style.width)).toBeLessThan(parseFloat(frame().style.height));
        fireEvent.click(screen.getByRole("button", { name: DEFAULT_LABELS.rotateFrame }));
        expect(parseFloat(frame().style.width)).toBeGreaterThan(parseFloat(frame().style.height));
    });

    it("keeps only the frame and its margin in the photo", async () => {
        const onCapture = vi.fn();
        const onClose = vi.fn();
        const { container } = render(<FramedCamera open onCapture={onCapture} onClose={onClose} margin={0} maxSide={10000} />);
        await waitFor(() => expect(container.querySelector("video").srcObject).toBeTruthy());
        const shutter = screen.getByRole("button", { name: DEFAULT_LABELS.capture });
        expect(shutter.disabled).toBe(true);
        startVideo(container);
        await waitFor(() => expect(shutter.disabled).toBe(false));

        await act(async () => {
            fireEvent.click(shutter);
        });

        // Stage 400x600, video 800x1200: scale 0.5, no offset. Frame 3:4 with
        // inset 0.06 * 400 = 24: width min(352, 552 * 0.75) = 352, height 469.33
        expect(drawImage).toHaveBeenCalledTimes(1);
        const [, sx, sy, sw, sh, , , dw, dh] = drawImage.mock.calls[0];
        expect(sx).toBe(48);
        expect(sw).toBe(704);
        // Both edges are rounded on their own: 130.67 -> 131, 1069.33 -> 1069
        const top = (600 - 352 / 0.75) / 2;
        expect(sy).toBe(Math.round(top * 2));
        expect(sh).toBe(Math.round((top + 352 / 0.75) * 2) - Math.round(top * 2));
        expect([dw, dh]).toEqual([sw, sh]);
        expect(onCapture).toHaveBeenCalledTimes(1);
        const [file, info] = onCapture.mock.calls[0];
        expect(file).toBeInstanceOf(File);
        expect(file.type).toBe("image/jpeg");
        expect(info).toEqual({ framed: true, width: sw, height: sh });
        expect(onClose).toHaveBeenCalled();
        expect(track.stop).toHaveBeenCalled();
    });

    it("offers the file picker when the camera is refused, and hands the file as picked", async () => {
        getUserMedia.mockRejectedValue(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
        const onCapture = vi.fn();
        const onClose = vi.fn();
        const { container } = render(<FramedCamera open onCapture={onCapture} onClose={onClose} />);
        await screen.findByText(DEFAULT_LABELS.cameraPermissionDenied);
        expect(screen.getByRole("button", { name: DEFAULT_LABELS.capture }).disabled).toBe(true);

        const picked = new File(["x"], "label.jpg", { type: "image/jpeg" });
        fireEvent.change(container.querySelector("[data-framed-camera-file]"), { target: { files: [picked] } });
        expect(onCapture).toHaveBeenCalledWith(picked, { framed: false, width: null, height: null });
        expect(onClose).toHaveBeenCalled();
    });

    it("falls back to the file picker without getUserMedia", async () => {
        Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
        render(<FramedCamera open onCapture={vi.fn()} onClose={vi.fn()} />);
        expect(await screen.findByText(DEFAULT_LABELS.cameraError)).toBeTruthy();
        expect(screen.getAllByRole("button", { name: DEFAULT_LABELS.pickFile }).length).toBeGreaterThan(0);
    });

    it("closes on the close button and on Escape", async () => {
        const onClose = vi.fn();
        render(<FramedCamera open onCapture={vi.fn()} onClose={onClose} />);
        fireEvent.click(screen.getByRole("button", { name: DEFAULT_LABELS.close }));
        expect(onClose).toHaveBeenCalledTimes(1);
        fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
    });

    it("uses the labels it is given", () => {
        render(<FramedCamera open onCapture={vi.fn()} onClose={vi.fn()} labels={{ title: "Étiquette" }} />);
        expect(screen.getByRole("heading", { name: "Étiquette" })).toBeTruthy();
    });
});
