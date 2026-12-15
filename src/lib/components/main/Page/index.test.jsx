import { describe, it, expect, vi, afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import { render, fireEvent, screen, waitFor } from "@testing-library/react";

import { Page } from "./";
import { fr } from "lib/locales";

const location = { pathname: "/" };

// happy-dom implements element.animate(): framer-motion then runs the page's
// animation natively, and one still running when a test rerenders or unmounts
// is cancelled with an AbortError rejection nobody listens to ("unhandled
// errors"). Without element.animate framer-motion uses its JS engine, which
// has no such promise (same as RoutingAnimationLayout's tests).
const nativeAnimate = Object.getOwnPropertyDescriptor(Element.prototype, "animate");

beforeAll(() => {
    if (nativeAnimate) delete Element.prototype.animate;
});

afterAll(() => {
    if (nativeAnimate) Object.defineProperty(Element.prototype, "animate", nativeAnimate);
});

describe("Page - compact header", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("renders no header when no header prop is given", () => {
        const { container } = render(<Page location={location}>content</Page>);
        expect(container.querySelector("header")).toBeNull();
        expect(screen.getByText("content")).toBeTruthy();
    });

    it("renders title, icon and actions", () => {
        render(
            <Page
                location={location}
                title="Interventions"
                icon={<i data-testid="page-icon" />}
                actions={() => <button type="button">Add</button>}
            />
        );

        expect(screen.getByRole("heading", { level: 1, name: "Interventions" })).toBeTruthy();
        expect(screen.getByTestId("page-icon")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Add" })).toBeTruthy();
    });

    it("calls onBack instead of history.back", () => {
        const onBack = vi.fn();
        const historyBack = vi.spyOn(window.history, "back").mockImplementation(() => {});

        render(<Page location={location} title="Detail" onBack={onBack} />);
        fireEvent.click(screen.getByRole("button", { name: "Back" }));

        expect(onBack).toHaveBeenCalledTimes(1);
        expect(historyBack).not.toHaveBeenCalled();
    });

    it("falls back to history.back with showBack alone", () => {
        const historyBack = vi.spyOn(window.history, "back").mockImplementation(() => {});

        render(<Page location={location} showBack />);
        fireEvent.click(screen.getByRole("button", { name: "Back" }));

        expect(historyBack).toHaveBeenCalledTimes(1);
    });

    it("translates the back button through labels", () => {
        render(<Page location={location} showBack labels={fr.Page} />);
        expect(screen.getByRole("button", { name: "Retour" })).toBeTruthy();
    });

    it("merges a top-level className onto the page container", () => {
        const { container } = render(<Page location={location} className="bg-red-500">x</Page>);
        const page = container.querySelector("[data-component='Page']");
        expect(page.className).toContain("bg-red-500");
        expect(page.className).not.toContain("bg-medium-bg");
    });
});

describe("Page - layout of the frozen viewport", () => {
    const wideScreen = () => vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
        matches: true,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
    }));

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("scrolls inside the screen on a landscape tablet, however wide", async () => {
        const { ViewportContext } = await import("lib/components/app/ViewportProvider/context");
        wideScreen();

        const { container } = render(
            <ViewportContext.Provider value={{ preference: "auto", viewport: "tablet", setPreference: vi.fn() }}>
                <Page location={location}>content</Page>
            </ViewportContext.Provider>
        );
        const page = container.querySelector('[data-component="Page"]');

        expect(page.className).toContain("h-dvh");
        expect(page.className).toContain("overflow-y-auto");
        expect(page.className).not.toContain("min-h-screen");
    });

    it("keeps the width rule without a ViewportProvider", () => {
        wideScreen();

        const { container } = render(<Page location={location}>content</Page>);

        expect(container.querySelector('[data-component="Page"]').className).toContain("min-h-screen");
    });
});

describe("Page - room kept for the Tabbar", () => {
    // jsdom lays nothing out: give the bar a size
    const TABBAR = { height: 64, width: 393 };
    let descriptors;

    beforeEach(() => {
        descriptors = {
            height: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight"),
            width: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth"),
        };
        Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
            configurable: true,
            get() { return this.dataset.component === "Tabbar" ? TABBAR.height : 0; },
        });
        Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
            configurable: true,
            get() { return this.dataset.component === "Tabbar" ? TABBAR.width : 0; },
        });
    });

    afterEach(() => {
        Object.defineProperty(HTMLElement.prototype, "offsetHeight", descriptors.height);
        Object.defineProperty(HTMLElement.prototype, "offsetWidth", descriptors.width);
    });

    const bar = <nav data-component="Tabbar">tabs</nav>;
    const room = (container) => container.querySelector("[data-component='Page']").style.getPropertyValue("--page-tabbar-height");

    it("keeps room for a bar present at mount", async () => {
        const { container } = render(<Page location={location}>{bar}</Page>);
        await waitFor(() => expect(room(container)).toBe("64px"));
    });

    it("keeps room for a bar that appears after the first render", async () => {
        const { container, rerender } = render(<Page location={location}>loading</Page>);
        await waitFor(() => expect(room(container)).toBe("0px"));
        rerender(<Page location={location}>{bar}</Page>);
        await waitFor(() => expect(room(container)).toBe("64px"));
    });

    it("gives the room back when the bar goes away", async () => {
        const { container, rerender } = render(<Page location={location}>{bar}</Page>);
        await waitFor(() => expect(room(container)).toBe("64px"));
        rerender(<Page location={location}>no bar</Page>);
        await waitFor(() => expect(room(container)).toBe("0px"));
    });
});
