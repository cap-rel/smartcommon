import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";

// The api and the global states are stubbed: the component only reads the
// stored user (logged in or not) and calls the two SmartAuth routes.
const { apiMock, gstMock } = vi.hoisted(() => ({
    apiMock: { get: null, post: null },
    gstMock: { values: {} },
}));

vi.mock("lib/hooks", async () => {
    const real = await vi.importActual("lib/hooks");
    return {
        ...real,
        useApi: () => apiMock,
        useGlobalStates: () => gstMock,
    };
});

vi.mock("lib/components", async () => {
    const real = await vi.importActual("lib/components");
    return {
        ...real,
        Button: ({ label, loading, onClick, buttonProps = {} }) => (
            <button type="button" disabled={loading} onClick={onClick} {...buttonProps}>{label}</button>
        ),
        Modal: ({ isOpen, title, children, showCloseButton, closeOnEscape, contentProps = {} }) => (isOpen
            ? (
                <div {...contentProps} data-title={title} data-closable={String(showCloseButton !== false || closeOnEscape !== false)}>
                    {children}
                </div>
            )
            : null),
    };
});

import { DeviceNoticesPrompt } from "./index";
import { DEFAULT_ENDPOINT, DEFAULT_LABELS } from "./props";

const NOTICES = [
    { id: 7, device_label: "Tablette atelier", paired_by: "Alice Admin", paired_at: 1763560800 },
    { id: 8, device_label: "Téléphone Paul", paired_by: "Alice Admin", paired_at: 1763564400 },
];

beforeEach(() => {
    gstMock.values = { user: { id: 12, entity: 1, accessToken: "token" } };
    apiMock.get = vi.fn(() => Promise.resolve({ notices: NOTICES }));
    apiMock.post = vi.fn(() => Promise.resolve({ ok: true }));
});

describe("DeviceNoticesPrompt", () => {
    it("asks nothing and shows nothing while logged out", async () => {
        gstMock.values = {};
        const { container } = render(<DeviceNoticesPrompt />);
        await act(async () => {});
        expect(apiMock.get).not.toHaveBeenCalled();
        expect(container.innerHTML).toBe("");
    });

    it("waits for the device identification before asking", async () => {
        gstMock.values = { user: { id: 12, entity: 1, accessToken: "token", deviceOptions: [] } };
        const { container } = render(<DeviceNoticesPrompt />);
        await act(async () => {});
        expect(apiMock.get).not.toHaveBeenCalled();
        expect(container.innerHTML).toBe("");
    });

    it("waits while the device picker of a recent SmartAuth is open (needsDevicePick)", async () => {
        gstMock.values = { user: { id: 12, entity: 1, accessToken: "token", deviceOptions: null, needsDevicePick: true } };
        const { container } = render(<DeviceNoticesPrompt />);
        await act(async () => {});
        expect(apiMock.get).not.toHaveBeenCalled();
        expect(container.innerHTML).toBe("");
    });

    it("checks on a device SmartAuth already knows (deviceOptions null after a password login)", async () => {
        gstMock.values = { user: { id: 12, entity: 1, accessToken: "token", deviceOptions: null, needsDevicePick: false } };
        render(<DeviceNoticesPrompt />);

        expect(await screen.findByTestId("device-notice-message")).toBeTruthy();
        expect(apiMock.get).toHaveBeenCalledWith(DEFAULT_ENDPOINT, { silent: true });
    });

    it("shows the first notice, with the device, who paired it and when", async () => {
        render(<DeviceNoticesPrompt />);

        const message = await screen.findByTestId("device-notice-message");
        expect(apiMock.get).toHaveBeenCalledWith(DEFAULT_ENDPOINT, { silent: true });
        expect(message.textContent).toContain("Tablette atelier");
        expect(message.textContent).toContain("Alice Admin");
        expect(message.textContent).not.toContain("1763560800");
        expect(screen.getByTestId("device-notice").getAttribute("data-title")).toBe(DEFAULT_LABELS.title);
    });

    it("cannot be dismissed without acknowledging", async () => {
        render(<DeviceNoticesPrompt />);
        const dialog = await screen.findByTestId("device-notice");
        expect(dialog.getAttribute("data-closable")).toBe("false");
    });

    it("acknowledges each notice on the server and moves to the next one", async () => {
        const { container } = render(<DeviceNoticesPrompt />);
        await screen.findByTestId("device-notice-message");

        fireEvent.click(screen.getByTestId("device-notice-acknowledge"));
        await waitFor(() => expect(screen.getByTestId("device-notice-message").textContent).toContain("Téléphone Paul"));
        expect(apiMock.post).toHaveBeenCalledWith(`${DEFAULT_ENDPOINT}/7/ack`, { silent: true });

        fireEvent.click(screen.getByTestId("device-notice-acknowledge"));
        await waitFor(() => expect(container.innerHTML).toBe(""));
        expect(apiMock.post).toHaveBeenLastCalledWith(`${DEFAULT_ENDPOINT}/8/ack`, { silent: true });
    });

    it("stays silent when the backend has no such route (older SmartAuth)", async () => {
        apiMock.get = vi.fn(() => Promise.reject(Object.assign(new Error("Not Found"), { status: 404 })));
        const { container } = render(<DeviceNoticesPrompt />);
        await waitFor(() => expect(apiMock.get).toHaveBeenCalled());
        await act(async () => {});
        expect(container.innerHTML).toBe("");
    });

    it("never shows the notices of the previous user to the next one", async () => {
        const { container, rerender } = render(<DeviceNoticesPrompt checkInterval={0} />);
        await screen.findByTestId("device-notice-message");

        // Another user logs in; his own notices are not read yet.
        let resolveNext;
        apiMock.get = vi.fn(() => new Promise((resolve) => { resolveNext = resolve; }));
        gstMock.values = { user: { id: 13, entity: 1, accessToken: "other" } };
        rerender(<DeviceNoticesPrompt checkInterval={0} />);
        expect(container.innerHTML).toBe("");

        await act(async () => { resolveNext({ notices: [] }); });
        expect(container.innerHTML).toBe("");
    });

    it("checks again when the app comes back to the foreground", async () => {
        apiMock.get = vi.fn(() => Promise.resolve({ notices: [] }));
        render(<DeviceNoticesPrompt checkInterval={0} />);
        await waitFor(() => expect(apiMock.get).toHaveBeenCalledTimes(1));

        Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
        await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
        expect(apiMock.get).toHaveBeenCalledTimes(2);
    });

    it("uses the labels passed in", async () => {
        render(
            <DeviceNoticesPrompt
                labels={{
                    title: "Nouvel appareil",
                    message: (device, pairedBy) => `${device} / ${pairedBy}`,
                    acknowledgeButton: "Compris",
                }}
            />
        );
        const message = await screen.findByTestId("device-notice-message");
        expect(message.textContent).toBe("Tablette atelier / Alice Admin");
        expect(screen.getByTestId("device-notice-acknowledge").textContent).toBe("Compris");
    });
});
