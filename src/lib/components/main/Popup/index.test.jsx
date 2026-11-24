import { describe, it, expect, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";

import { Popup } from "./index";

describe("Popup - keepMounted", () => {
    it("keeps children in the DOM when closed, by default (preserves close animation)", () => {
        const { queryByText } = render(
            <Popup isOpen={false} title="t">
                <span>popup-body</span>
            </Popup>
        );
        expect(queryByText("popup-body")).not.toBeNull();
    });

    it("unmounts children when closed and keepMounted is false", () => {
        const { queryByText } = render(
            <Popup isOpen={false} keepMounted={false} title="t">
                <span>popup-body</span>
            </Popup>
        );
        expect(queryByText("popup-body")).toBeNull();
    });

    it("still renders children when open even with keepMounted false", () => {
        const { queryByText } = render(
            <Popup isOpen={true} keepMounted={false} title="t">
                <span>popup-body</span>
            </Popup>
        );
        expect(queryByText("popup-body")).not.toBeNull();
    });
});

describe("Popup - overlay click", () => {
    const overlayOf = (container) => container.ownerDocument.querySelector('[data-component="Overlay"]');

    it("closes on overlay click by default", () => {
        const close = vi.fn();
        const { container } = render(<Popup isOpen close={close}>body</Popup>);

        fireEvent.click(overlayOf(container));

        expect(close).toHaveBeenCalledTimes(1);
    });

    it("ignores the overlay click without throwing when closeOnClickOverlay is false", () => {
        const close = vi.fn();
        const onError = vi.fn((e) => e.preventDefault());
        window.addEventListener("error", onError);
        const { container } = render(<Popup isOpen close={close} closeOnClickOverlay={false}>body</Popup>);

        fireEvent.click(overlayOf(container));
        window.removeEventListener("error", onError);

        expect(onError).not.toHaveBeenCalled();
        expect(close).not.toHaveBeenCalled();
    });

    it("forwards Overlay onClick to the consumer", () => {
        const onClick = vi.fn();
        const { container } = render(<Popup isOpen Overlay={{ onClick }}>body</Popup>);

        fireEvent.click(overlayOf(container));

        expect(onClick).toHaveBeenCalledTimes(1);
    });
});
