import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, act } from "@testing-library/react";

import { AudiosUploader } from "lib/components/form/AudiosUploader";
import { VideosUploader } from "lib/components/form/VideosUploader";

// The capture of an audio or a video carries the coordinates of the place
// where it was taken: the geolocation answers asynchronously and must be
// awaited before the file lands in the value.
const position = { coords: { latitude: 45.75, longitude: 4.85 } };

describe.each([
    ["AudiosUploader", AudiosUploader, "audio/webm"],
    ["VideosUploader", VideosUploader, "video/webm"],
])("%s - capture location", (_, Uploader, mime) => {
    let geolocation;

    beforeEach(() => {
        vi.useFakeTimers();
        geolocation = { getCurrentPosition: vi.fn() };
        vi.spyOn(globalThis.navigator, "geolocation", "get").mockReturnValue(geolocation);
        vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:preview");
        vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    const capture = async (props) => {
        const { container } = render(<Uploader CaptureButton={{ buttonProps: { "data-testid": "capture" } }} { ...props } />);
        fireEvent.click(container.querySelector("[data-testid='capture']"));
        act(() => { vi.runAllTimers(); });
        const file = new File(["x"], "take.webm", { type: mime });
        await act(async () => {
            fireEvent.change(container.querySelector("input[type='file']"), { target: { files: [file] } });
        });
        return container;
    };

    it("stores the coordinates that arrive after the file", async () => {
        let answer;
        geolocation.getCurrentPosition.mockImplementation((success) => { answer = () => success(position); });
        const onChange = vi.fn();

        await capture({ value: null, onChange });
        expect(onChange).not.toHaveBeenCalled();

        await act(async () => { answer(); });

        expect(onChange.mock.lastCall[0].gpsPoints).toEqual([45.75, 4.85]);
        expect(onChange.mock.lastCall[0].capture).toBe(true);
    });

    it("still adds the file without coordinates when the geolocation fails", async () => {
        geolocation.getCurrentPosition.mockImplementation((success, error) => error({ code: 1 }));
        vi.spyOn(console, "error").mockImplementation(() => {});
        const onChange = vi.fn();

        await capture({ value: null, onChange });

        expect(onChange.mock.lastCall[0].gpsPoints).toEqual([null, null]);
    });
});
