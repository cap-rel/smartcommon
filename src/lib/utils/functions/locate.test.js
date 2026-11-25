import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

import { locate, LOCATE_TIMEOUT_MS, LOCATE_WATCHDOG_MS } from "./others";

const position = { coords: { latitude: 45.75, longitude: 4.85 } };

describe("locate", () => {
    let geolocation;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(console, "log").mockImplementation(() => {});
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(console, "warn").mockImplementation(() => {});
        geolocation = { getCurrentPosition: vi.fn() };
        vi.spyOn(globalThis.navigator, "geolocation", "get").mockReturnValue(geolocation);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it("passes [lat, lng] and the raw position on success", () => {
        geolocation.getCurrentPosition.mockImplementation((success) => success(position));
        const success = vi.fn();
        const error = vi.fn();

        locate(success, error);

        expect(success).toHaveBeenCalledWith([45.75, 4.85], position);
        expect(error).not.toHaveBeenCalled();
    });

    it("asks the browser for a bounded fix, overridable by the caller", () => {
        locate(vi.fn(), vi.fn());
        expect(geolocation.getCurrentPosition.mock.lastCall[2]).toEqual({ timeout: LOCATE_TIMEOUT_MS });

        locate(vi.fn(), vi.fn(), { timeout: 5000, enableHighAccuracy: true, watchdogMs: 9000 });
        expect(geolocation.getCurrentPosition.mock.lastCall[2]).toEqual({ timeout: 5000, enableHighAccuracy: true });
    });

    it("fails with a timeout when the browser never answers (ignored permission prompt)", () => {
        const success = vi.fn();
        const error = vi.fn();

        locate(success, error);
        vi.advanceTimersByTime(LOCATE_WATCHDOG_MS - 1);
        expect(error).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1);
        expect(error).toHaveBeenCalledTimes(1);
        expect(error.mock.lastCall[0].code).toBe(3);
        expect(success).not.toHaveBeenCalled();
    });

    it("drops a position arriving after the watchdog fired", () => {
        let answer;
        geolocation.getCurrentPosition.mockImplementation((success) => { answer = () => success(position); });
        const success = vi.fn();
        const error = vi.fn();

        locate(success, error);
        vi.advanceTimersByTime(LOCATE_WATCHDOG_MS);
        answer();

        expect(error).toHaveBeenCalledTimes(1);
        expect(success).not.toHaveBeenCalled();
    });

    it("does not fire the watchdog once the browser answered", () => {
        geolocation.getCurrentPosition.mockImplementation((success, fail) => fail({ code: 1 }));
        const error = vi.fn();

        locate(vi.fn(), error);
        vi.advanceTimersByTime(LOCATE_WATCHDOG_MS * 2);

        expect(error).toHaveBeenCalledTimes(1);
        expect(error).toHaveBeenCalledWith({ code: 1 });
    });

    it("fails at once without the Geolocation API instead of throwing", () => {
        vi.spyOn(globalThis.navigator, "geolocation", "get").mockReturnValue(undefined);
        const error = vi.fn();

        expect(() => locate(vi.fn(), error)).not.toThrow();
        expect(error).toHaveBeenCalledTimes(1);
        expect(error.mock.lastCall[0].code).toBe(2);
    });

    it("fails instead of throwing when the browser call throws", () => {
        geolocation.getCurrentPosition.mockImplementation(() => { throw new Error("blocked"); });
        const error = vi.fn();

        expect(() => locate(vi.fn(), error)).not.toThrow();
        expect(error).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(LOCATE_WATCHDOG_MS);
        expect(error).toHaveBeenCalledTimes(1);
    });
});
