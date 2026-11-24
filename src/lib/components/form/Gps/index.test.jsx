import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, screen, act } from "@testing-library/react";

import { Gps } from "./";
import { propTypes } from "./props";

const position = {
    coords: { latitude: 45.75, longitude: 4.85, accuracy: 12 },
    timestamp: 1700000000000,
};

const geolocation = {};

describe("Gps - onLocate", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(console, "log").mockImplementation(() => {});
        vi.spyOn(globalThis.navigator, "geolocation", "get").mockReturnValue(geolocation);
        geolocation.getCurrentPosition = vi.fn(success => success(position));
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    const locate = () => {
        fireEvent.click(screen.getByRole("button"));
        act(() => {
            vi.advanceTimersByTime(1000);
        });
    };

    it("calls onChange with [lat, lng] then onLocate with the full coords and position", () => {
        const calls = [];
        const onChange = vi.fn(value => calls.push(["change", value]));
        const onLocate = vi.fn((coords, raw) => calls.push(["locate", coords, raw]));

        render(<Gps value={null} onChange={onChange} onLocate={onLocate} />);
        locate();

        expect(calls).toEqual([
            ["change", [45.75, 4.85]],
            ["locate", position.coords, position],
        ]);
    });

    it("still works without onLocate", () => {
        const onChange = vi.fn();

        render(<Gps value={null} onChange={onChange} />);
        locate();

        expect(onChange).toHaveBeenCalledWith([45.75, 4.85], expect.anything());
    });

    it("does not call onLocate when geolocation fails", () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        geolocation.getCurrentPosition = vi.fn((success, error) => error({ code: 1 }));
        const onLocate = vi.fn();

        render(<Gps value={null} onChange={vi.fn()} onLocate={onLocate} />);
        locate();

        expect(onLocate).not.toHaveBeenCalled();
    });
});

describe("Gps - empty point", () => {
    const rules = (value) => {
        const onError = vi.fn();
        render(<Gps required value={value} onChange={vi.fn()} onError={onError} />);
        return Object.fromEntries(onError.mock.calls);
    };

    it.each([[null], [["", ""]], [[null, null]]])("treats %o as empty", (value) => {
        expect(rules(value)).toEqual({ required: true });
    });

    it("accepts a located point", () => {
        expect(rules([45.75, 4.85])).toEqual({ required: false });
    });

    it("shows the empty state for blank coordinates", () => {
        render(<Gps value={["", ""]} onChange={vi.fn()} />);
        expect(screen.getByText("No location saved")).toBeTruthy();
    });
});

describe("Gps - hidden inputs", () => {
    it.each([[null], [undefined], [[null, null]]])("render %o without React value warnings", (value) => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
        const { container } = render(<Gps name="position" value={value} onChange={vi.fn()} />);

        const hidden = container.querySelectorAll("input[name='position']");
        expect([...hidden].map(input => input.value)).toEqual(["", ""]);
        expect(consoleError).not.toHaveBeenCalled();
        consoleError.mockRestore();
    });
});

describe("Gps - styling slots", () => {
    it("declares only the slots the component reads", () => {
        const dead = [
            "requiredStarProps", "inputContainerProps", "multipleGpsContainerProps", "gpsPointsContainerProps",
            "inputProps", "locationTypeIconProps", "latitudeProps", "longitudeProps", "deleteIconProps",
            "locationButtonProps", "locationButtonIconProps", "locationButtonSpinnerProps", "locationButtonLabelProps",
            "mapButtonProps", "mapButtonIconProps", "mapButtonSpinnerProps", "mapButtonLabelProps",
        ];
        expect(Object.keys(propTypes).filter(key => dead.includes(key))).toEqual([]);
    });

    it("styles the locate button through LocateButton and the star through starProps", () => {
        render(
            <Gps
                label="Position"
                required
                value={null}
                onChange={vi.fn()}
                LocateButton={{ buttonProps: { "data-testid": "locate" } }}
                starProps={{ "data-testid": "star" }}
            />
        );
        expect(screen.getByTestId("locate").tagName).toBe("BUTTON");
        expect(screen.getByTestId("star").textContent).toBe("*");
    });
});

describe("Gps - locate button", () => {
    afterEach(() => vi.restoreAllMocks());

    it("locates at once, without waiting", () => {
        vi.spyOn(globalThis.navigator, "geolocation", "get").mockReturnValue({ getCurrentPosition: vi.fn((success) => success(position)) });
        const onChange = vi.fn();
        render(<Gps value={null} onChange={onChange} />);

        fireEvent.click(screen.getByRole("button", { name: "Locate" }));

        expect(onChange.mock.lastCall[0]).toEqual([45.75, 4.85]);
    });

    it("leaves the loading state when the Geolocation API is missing", () => {
        vi.spyOn(globalThis.navigator, "geolocation", "get").mockReturnValue(undefined);
        const onChange = vi.fn();
        render(<Gps value={null} onChange={onChange} />);

        fireEvent.click(screen.getByRole("button", { name: "Locate" }));

        expect(onChange).not.toHaveBeenCalled();
        expect(screen.getByRole("button", { name: "Locate" }).disabled).toBe(false);
    });

    it("cannot locate a read-only field", () => {
        render(<Gps readOnly value={null} onChange={vi.fn()} />);
        expect(screen.getByRole("button", { name: "Locate" }).disabled).toBe(true);
    });
});

describe("Gps - multiple", () => {
    beforeEach(() => {
        vi.spyOn(globalThis.navigator, "geolocation", "get").mockReturnValue({ getCurrentPosition: vi.fn((success) => success(position)) });
    });
    afterEach(() => vi.restoreAllMocks());

    it("adds each location to the list of points", () => {
        const onChange = vi.fn();
        render(<Gps multiple value={[[1, 2]]} onChange={onChange} />);

        fireEvent.click(screen.getByRole("button", { name: "Locate" }));

        expect(onChange.mock.lastCall[0]).toEqual([[1, 2], [45.75, 4.85]]);
    });

    it("lists the points, counts them and deletes one", () => {
        const onChange = vi.fn();
        render(<Gps multiple value={[[1, 2], [3, 4]]} onChange={onChange} />);

        expect(screen.getByText("1, 2")).toBeTruthy();
        expect(screen.getByText("2 locations saved")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Delete location 1" }));

        expect(onChange.mock.lastCall[0]).toEqual([[3, 4]]);
    });

    it("is empty without a real point", () => {
        const onError = vi.fn();
        render(<Gps multiple required value={[["", ""]]} onChange={vi.fn()} onError={onError} />);

        expect(Object.fromEntries(onError.mock.calls)).toEqual({ required: true });
        expect(screen.getByText("No location saved")).toBeTruthy();
    });

    it("keeps the points of an uncontrolled field", () => {
        render(<Gps multiple defaultValue={[[1, 2]]} />);

        fireEvent.click(screen.getByRole("button", { name: "Locate" }));

        expect(screen.getByText("2 locations saved")).toBeTruthy();
        expect(screen.getByText("45.75, 4.85")).toBeTruthy();
    });
});
