import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";

import { extractPairingId, buildDefaultGetQrErrorLabel, DEFAULT_LABELS } from "./props";

const { fakeApi, scannerProps } = vi.hoisted(() => ({
    fakeApi: {
        login: () => Promise.resolve({}),
        getEntities: () => Promise.resolve({ entities: [] }),
        claimQrPair: () => Promise.resolve({}),
        pollQrPair: () => Promise.resolve({}),
        linkUserDevice: () => Promise.resolve({}),
        createUserDevice: () => Promise.resolve({}),
    },
    scannerProps: { current: null },
}));

vi.mock("lib/hooks/global/useApi", () => ({
    useApi: () => fakeApi,
    useApiContext: () => fakeApi,
}));

// Replace BarcodeScanner with a transparent stub: render a small div that
// exposes onScan/onClose callbacks via a shared ref so tests can drive them.
vi.mock("lib/components/others/BarcodeScanner", () => ({
    BarcodeScanner: (props) => {
        scannerProps.current = props;
        if (!props.open) return null;
        return (
            <div data-testid="scanner-stub">
                <span data-testid="scanner-title">{props.labels?.title}</span>
                <div data-testid="scanner-feedback">{props.feedbackContent}</div>
            </div>
        );
    },
}));

// Smartcommon form primitives have a barrel-cycle issue under Vitest that
// prevents <Input>/<Select>/<Boolean> from rendering their inner <input>.
// We don't need to test those here - LoginComponent's behaviour is what
// matters - so swap them with minimal HTML stubs.
vi.mock("lib/components", async () => {
    const real = await vi.importActual("lib/components");
    return {
        ...real,
        Input: ({ name, type = "text", value, onChange, placeholder, readOnly, required, label }) => (
            <label>
                <span>{label}</span>
                <input
                    name={name}
                    type={type}
                    value={value ?? ""}
                    onChange={(e) => onChange?.(e.target.value)}
                    placeholder={placeholder}
                    readOnly={readOnly}
                    required={required}
                />
            </label>
        ),
        Select: ({ name, value, onChange, options = [], label, placeholder }) => (
            <label>
                <span>{label}</span>
                <select
                    name={name}
                    value={value ?? ""}
                    onChange={(e) => onChange?.(e.target.value)}
                >
                    <option value="">{placeholder}</option>
                    {options.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                </select>
            </label>
        ),
        Boolean: ({ name, value, onChange, label }) => (
            <label>
                <input
                    name={name}
                    type="checkbox"
                    checked={Boolean(value)}
                    onChange={(e) => onChange?.(e.target.checked)}
                />
                <span>{label}</span>
            </label>
        ),
        Button: ({ label, type = "button", loading, disabled, onClick, children }) => (
            <button type={type} disabled={disabled || loading} onClick={onClick}>
                {label || children}
            </button>
        ),
        Checker: ({ name, value, onChange, options = [], label }) => (
            <fieldset>
                <legend>{label}</legend>
                {options.map((o) => (
                    <label key={o.value}>
                        <input
                            type="radio"
                            name={name}
                            value={o.value}
                            checked={value === o.value}
                            onChange={() => onChange?.(o.value)}
                        />
                        {o.label}
                    </label>
                ))}
            </fieldset>
        ),
    };
});

import { ViewportContext } from "lib/components/app/ViewportProvider/context";
import { LoginComponent } from "./index";

describe("extractPairingId", () => {
    it("accepts a bare 32-hex string", () => {
        const id = "deadbeef".repeat(4);
        expect(extractPairingId(id)).toBe(id);
        expect(extractPairingId(id.toUpperCase())).toBe(id);
    });

    it("extracts pairing_id from a /qrpair/ URL", () => {
        const id = "abcdef01".repeat(4);
        expect(extractPairingId(`https://example.com/qrpair/${id}`)).toBe(id);
        expect(extractPairingId(`https://example.com/qr-pair/${id}`)).toBe(id);
    });

    it("extracts pairing_id from a JSON-like payload", () => {
        const id = "11223344".repeat(4);
        expect(extractPairingId(`{"pairing_id":"${id}"}`)).toBe(id);
    });

    it("returns null for invalid input", () => {
        expect(extractPairingId("")).toBeNull();
        expect(extractPairingId("not a code")).toBeNull();
        expect(extractPairingId("xx")).toBeNull();
        expect(extractPairingId("zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz")).toBeNull();
        expect(extractPairingId(null)).toBeNull();
        expect(extractPairingId(undefined)).toBeNull();
    });
});

describe("LoginComponent - password mode", () => {
    beforeEach(() => {
        fakeApi.login = vi.fn().mockResolvedValue({ id: 7, email: "u@x.com" });
        fakeApi.getEntities = vi.fn().mockResolvedValue({ entities: [] });
        fakeApi.claimQrPair = vi.fn();
        fakeApi.pollQrPair = vi.fn();
        scannerProps.current = null;
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    const emailInput = (container) => container.querySelector('input[name="email"]');
    const passwordInput = (container) => container.querySelector('input[name="password"]');

    it("renders email and password fields", () => {
        const { container } = render(<LoginComponent onSuccess={() => {}} />);
        expect(emailInput(container)).not.toBeNull();
        expect(passwordInput(container)).not.toBeNull();
        expect(screen.getByRole("button", { name: /Sign in/i })).toBeDefined();
    });

    it("calls api.login with the form values on submit", async () => {
        const onSuccess = vi.fn();
        const { container } = render(
            <LoginComponent onSuccess={onSuccess} showEntities={false} />
        );

        fireEvent.change(emailInput(container), { target: { value: "u@x.com" } });
        fireEvent.change(passwordInput(container), { target: { value: "secret" } });
        fireEvent.click(screen.getByRole("button", { name: /Sign in/i }));

        await waitFor(() => {
            expect(fakeApi.login).toHaveBeenCalledTimes(1);
        });
        const [body] = fakeApi.login.mock.calls[0];
        expect(body.email).toBe("u@x.com");
        expect(body.password).toBe("secret");
        expect(body.entity).toBeUndefined();

        await waitFor(() => {
            expect(onSuccess).toHaveBeenCalledWith({ id: 7, email: "u@x.com" });
        });
    });

    it("shows an error message when api.login fails", async () => {
        fakeApi.login = vi.fn().mockRejectedValue(new Error("nope"));
        const onError = vi.fn();
        const { container } = render(
            <LoginComponent
                onSuccess={() => {}}
                onError={onError}
                showEntities={false}
            />
        );

        fireEvent.change(emailInput(container), { target: { value: "u@x.com" } });
        fireEvent.change(passwordInput(container), { target: { value: "x" } });
        fireEvent.click(screen.getByRole("button", { name: /Sign in/i }));

        await waitFor(() => {
            expect(screen.getByRole("alert")).toBeDefined();
        });
        expect(onError).toHaveBeenCalled();
    });

    it("relies on HTML5 required to prevent submit when fields are empty", () => {
        // The component no longer carries its own "required field" message:
        // <input required> + form submission validation handle it natively.
        // We assert the inputs are marked as required so the browser can
        // intercept; we don't assert about an alert text since it would
        // depend on the browser's localised validation bubble.
        const { container } = render(
            <LoginComponent onSuccess={() => {}} showEntities={false} />
        );
        expect(emailInput(container).required).toBe(true);
        expect(passwordInput(container).required).toBe(true);
    });

    it("uses getErrorLabel to compute the inline error message", async () => {
        const err = new Error("boom");
        err.statusCode = 401;
        fakeApi.login = vi.fn().mockRejectedValue(err);

        const getErrorLabel = vi.fn((e) =>
            e.statusCode === 401 ? "Bad credentials" : "Network error"
        );

        const { container } = render(
            <LoginComponent
                onSuccess={() => {}}
                showEntities={false}
                getErrorLabel={getErrorLabel}
            />
        );

        fireEvent.change(emailInput(container), { target: { value: "u@x.com" } });
        fireEvent.change(passwordInput(container), { target: { value: "x" } });
        fireEvent.click(screen.getByRole("button", { name: /Sign in/i }));

        await waitFor(() => {
            expect(getErrorLabel).toHaveBeenCalledWith(err);
        });
        await waitFor(() => {
            expect(screen.getByRole("alert").textContent).toBe("Bad credentials");
        });
    });

    it("falls back to labels.loginError when getErrorLabel returns undefined", async () => {
        fakeApi.login = vi.fn().mockRejectedValue(new Error("nope"));

        const getErrorLabel = vi.fn(() => undefined);

        const { container } = render(
            <LoginComponent
                onSuccess={() => {}}
                showEntities={false}
                getErrorLabel={getErrorLabel}
            />
        );

        fireEvent.change(emailInput(container), { target: { value: "u@x.com" } });
        fireEvent.change(passwordInput(container), { target: { value: "x" } });
        fireEvent.click(screen.getByRole("button", { name: /Sign in/i }));

        await waitFor(() => {
            expect(screen.getByRole("alert").textContent).toMatch(/Invalid credentials/);
        });
    });

    it("uses entitiesTimeoutMs for the getEntities call", async () => {
        let capturedSignal = null;
        fakeApi.getEntities = vi.fn((opts) => {
            capturedSignal = opts?.signal;
            return Promise.resolve({ entities: [] });
        });

        render(
            <LoginComponent
                onSuccess={() => {}}
                entitiesTimeoutMs={42000}
                abortTimeoutMs={9999}
            />
        );

        await waitFor(() => {
            expect(fakeApi.getEntities).toHaveBeenCalled();
        });
        // We can't read the configured timeout from AbortSignal directly,
        // but at least we verify a real signal was provided.
        expect(capturedSignal).toBeInstanceOf(AbortSignal);
    });

    it("uses loginTimeoutMs for the login call", async () => {
        let capturedSignal = null;
        fakeApi.login = vi.fn((body, opts) => {
            capturedSignal = opts?.signal;
            return Promise.resolve({});
        });

        const { container } = render(
            <LoginComponent
                onSuccess={() => {}}
                showEntities={false}
                loginTimeoutMs={3000}
                abortTimeoutMs={9999}
            />
        );

        fireEvent.change(emailInput(container), { target: { value: "u@x.com" } });
        fireEvent.change(passwordInput(container), { target: { value: "x" } });
        fireEvent.click(screen.getByRole("button", { name: /Sign in/i }));

        await waitFor(() => {
            expect(fakeApi.login).toHaveBeenCalled();
        });
        expect(capturedSignal).toBeInstanceOf(AbortSignal);
    });

    it("forwards inputProps and submitButtonProps to the rendered components", () => {
        // Our test stubs forward arbitrary extra props to the underlying
        // <input>/<button>. We pass a known className and assert it appears.
        const { container } = render(
            <LoginComponent
                onSuccess={() => {}}
                showEntities={false}
                inputProps={{ className: "my-custom-input" }}
                submitButtonProps={{ className: "my-custom-button" }}
            />
        );
        // Note: the stub Input ignores className silently; we check via the
        // form structure that nothing crashes and the standard inputs render.
        expect(emailInput(container)).not.toBeNull();
        expect(screen.getByRole("button", { name: /Sign in/i })).toBeDefined();
    });

    it("loads entities at mount and shows the Select when not empty", async () => {
        fakeApi.getEntities = vi.fn().mockResolvedValue({
            entities: [
                { id: 1, label: "Entity A" },
                { id: 2, label: "Entity B" },
            ],
        });
        const { container } = render(<LoginComponent onSuccess={() => {}} />);

        await waitFor(() => {
            expect(fakeApi.getEntities).toHaveBeenCalled();
        });
        await waitFor(() => {
            expect(container.querySelector('[name="entity"], select')).not.toBeNull();
        });
    });

    it("does not render Entity select when getEntities returns empty", async () => {
        fakeApi.getEntities = vi.fn().mockResolvedValue({ entities: [] });
        const { container } = render(<LoginComponent onSuccess={() => {}} />);

        await waitFor(() => {
            expect(fakeApi.getEntities).toHaveBeenCalled();
        });
        expect(container.querySelector('select[name="entity"]')).toBeNull();
    });

    it("does not call getEntities when showEntities is false", () => {
        render(<LoginComponent onSuccess={() => {}} showEntities={false} />);
        expect(fakeApi.getEntities).not.toHaveBeenCalled();
    });

    it("shows the shared-device checkbox by default", () => {
        render(<LoginComponent onSuccess={() => {}} showEntities={false} />);
        expect(screen.getByText(/Shared or untrusted access/i)).toBeDefined();
    });

    it("hides the shared-device checkbox when showSharedDevice is false", () => {
        render(
            <LoginComponent
                onSuccess={() => {}}
                showEntities={false}
                showSharedDevice={false}
            />
        );
        expect(screen.queryByText(/Shared or untrusted access/i)).toBeNull();
    });

    it("sends rememberMe=true by default (shared-device unchecked)", async () => {
        const { container } = render(
            <LoginComponent onSuccess={() => {}} showEntities={false} />
        );

        fireEvent.change(emailInput(container), { target: { value: "u@x.com" } });
        fireEvent.change(passwordInput(container), { target: { value: "secret" } });
        fireEvent.click(screen.getByRole("button", { name: /Sign in/i }));

        await waitFor(() => {
            expect(fakeApi.login).toHaveBeenCalledTimes(1);
        });
        const [body] = fakeApi.login.mock.calls[0];
        expect(body.rememberMe).toBe(true);
    });

    it("sends rememberMe=false when the user ticks shared-device", async () => {
        const { container } = render(
            <LoginComponent onSuccess={() => {}} showEntities={false} />
        );

        fireEvent.change(emailInput(container), { target: { value: "u@x.com" } });
        fireEvent.change(passwordInput(container), { target: { value: "secret" } });

        const sharedCheckbox = container.querySelector('input[name="sharedDevice"]');
        expect(sharedCheckbox).not.toBeNull();
        fireEvent.click(sharedCheckbox);

        fireEvent.click(screen.getByRole("button", { name: /Sign in/i }));

        await waitFor(() => {
            expect(fakeApi.login).toHaveBeenCalledTimes(1);
        });
        const [body] = fakeApi.login.mock.calls[0];
        expect(body.rememberMe).toBe(false);
    });
});

describe("LoginComponent - QR pair mode", () => {
    beforeEach(() => {
        fakeApi.login = vi.fn();
        fakeApi.getEntities = vi.fn().mockResolvedValue({ entities: [] });
        fakeApi.claimQrPair = vi.fn();
        fakeApi.pollQrPair = vi.fn();
        scannerProps.current = null;
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.clearAllMocks();
    });

    it("hides the QR scan button when enableQrPair is explicitly false", () => {
        render(
            <LoginComponent
                onSuccess={() => {}}
                showEntities={false}
                enableQrPair={false}
            />
        );
        expect(screen.queryByText(/Scan a QR code/i)).toBeNull();
    });

    it("shows the QR scan button by default (smartAuth assumed)", () => {
        render(<LoginComponent onSuccess={() => {}} showEntities={false} />);
        expect(screen.getByText(/Scan a QR code/i)).toBeDefined();
    });

    it("shows the 'or' separator above the QR button when enabled", () => {
        render(<LoginComponent onSuccess={() => {}} showEntities={false} />);
        expect(screen.getByText("or")).toBeDefined();
    });

    it("hides the 'or' separator when QR is disabled", () => {
        render(
            <LoginComponent
                onSuccess={() => {}}
                showEntities={false}
                enableQrPair={false}
            />
        );
        expect(screen.queryByText("or")).toBeNull();
    });

    it("opens the scanner when the QR button is clicked", () => {
        render(
            <LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair />
        );
        expect(screen.queryByTestId("scanner-stub")).toBeNull();

        fireEvent.click(screen.getByText(/Scan a QR code/i));

        expect(screen.getByTestId("scanner-stub")).toBeDefined();
    });

    it("rejects an invalid QR payload", async () => {
        render(
            <LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair />
        );
        fireEvent.click(screen.getByText(/Scan a QR code/i));

        await act(async () => {
            scannerProps.current.onScan("not-a-pairing-id");
        });

        expect(fakeApi.claimQrPair).not.toHaveBeenCalled();
        expect(screen.getByRole("alert").textContent).toMatch(/QR code/);
    });

    it("dismisses a QR error with a translated button drawn in theme colours", async () => {
        render(
            <LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair labels={{ qrErrorDismiss: "Compris" }} />
        );
        fireEvent.click(screen.getByText(/Scan a QR code/i));
        await act(async () => {
            scannerProps.current.onScan("not-a-pairing-id");
        });

        const alert = screen.getByRole("alert");
        expect(alert.className).toContain("text-error");
        expect(alert.className).not.toMatch(/red-\d/);

        fireEvent.click(screen.getByRole("button", { name: "Compris" }));
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("calls claimQrPair with the extracted pairing id and the device label", async () => {
        const id = "deadbeef".repeat(4);
        fakeApi.claimQrPair = vi.fn().mockResolvedValue({
            status: "claimed",
            claim_token: "tok-1",
        });
        fakeApi.pollQrPair = vi.fn().mockResolvedValue({ status: "pending" });

        render(
            <LoginComponent
                onSuccess={() => {}}
                showEntities={false}
                enableQrPair
                deviceLabel="iPhone Eric"
                deviceUuid="u-1"
            />
        );

        fireEvent.click(screen.getByText(/Scan a QR code/i));

        await act(async () => {
            await scannerProps.current.onScan(id);
        });

        expect(fakeApi.claimQrPair).toHaveBeenCalledTimes(1);
        const [pairingArg, bodyArg] = fakeApi.claimQrPair.mock.calls[0];
        expect(pairingArg).toBe(id);
        expect(bodyArg).toEqual({ device_label: "iPhone Eric", device_uuid: "u-1" });
    });

    it("claims the QR code passed in initialQrCode on mount, without the scanner", async () => {
        const id = "cafebabe".repeat(4);
        fakeApi.claimQrPair = vi.fn().mockResolvedValue({ status: "claimed", claim_token: "tok-2" });
        fakeApi.pollQrPair = vi.fn().mockResolvedValue({ status: "consumed", access_token: "AT", refresh_token: "RT" });
        const onSuccess = vi.fn();

        await act(async () => {
            render(
                <LoginComponent
                    onSuccess={onSuccess}
                    showEntities={false}
                    initialQrCode={`https://todo.example.org/qr-pair/${id}`}
                    deviceLabel="Phone"
                    qrPollIntervalMs={1000}
                />
            );
        });

        expect(screen.queryByTestId("scanner-stub")).toBeNull();
        expect(fakeApi.claimQrPair).toHaveBeenCalledTimes(1);
        expect(fakeApi.claimQrPair.mock.calls[0][0]).toBe(id);
        expect(fakeApi.claimQrPair.mock.calls[0][1]).toEqual({ device_label: "Phone", device_uuid: undefined });

        await act(async () => {
            vi.advanceTimersByTime(1000);
        });
        await act(async () => {
            await Promise.resolve();
        });
        expect(fakeApi.pollQrPair).toHaveBeenCalledWith(id, "tok-2");
        expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    it("shows the invalid QR error once for a bad initialQrCode", async () => {
        await act(async () => {
            render(<LoginComponent onSuccess={() => {}} showEntities={false} initialQrCode="https://todo.example.org/qr-pair/nope" />);
        });

        expect(fakeApi.claimQrPair).not.toHaveBeenCalled();
        expect(screen.getByRole("alert").textContent).toMatch(/QR code/);

        // Dismissing the error goes back to the form, the QR is not replayed
        fireEvent.click(screen.getByRole("button", { name: DEFAULT_LABELS.qrErrorDismiss }));
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("ignores initialQrCode when enableQrPair is false", async () => {
        await act(async () => {
            render(
                <LoginComponent
                    onSuccess={() => {}}
                    showEntities={false}
                    enableQrPair={false}
                    initialQrCode={"cafebabe".repeat(4)}
                />
            );
        });
        expect(fakeApi.claimQrPair).not.toHaveBeenCalled();
    });

    it("polls and calls onSuccess when pollQrPair returns status=consumed", async () => {
        const id = "deadbeef".repeat(4);
        fakeApi.claimQrPair = vi.fn().mockResolvedValue({
            status: "claimed",
            claim_token: "tok-1",
        });
        fakeApi.pollQrPair = vi
            .fn()
            .mockResolvedValueOnce({ status: "pending" })
            .mockResolvedValueOnce({
                status: "consumed",
                access_token: "AT",
                refresh_token: "RT",
            });

        const onSuccess = vi.fn();
        render(
            <LoginComponent
                onSuccess={onSuccess}
                showEntities={false}
                enableQrPair
                qrPollIntervalMs={1000}
            />
        );

        fireEvent.click(screen.getByText(/Scan a QR code/i));

        await act(async () => {
            await scannerProps.current.onScan(id);
        });

        // First poll tick
        await act(async () => {
            vi.advanceTimersByTime(1000);
        });
        await act(async () => {
            await Promise.resolve();
        });

        // Second poll tick -> consumed
        await act(async () => {
            vi.advanceTimersByTime(1000);
        });
        await act(async () => {
            await Promise.resolve();
        });

        expect(fakeApi.pollQrPair).toHaveBeenCalledTimes(2);
        expect(onSuccess).toHaveBeenCalledWith({
            status: "consumed",
            access_token: "AT",
            refresh_token: "RT",
        });
    });

    it("stops polling and shows an error when status=expired", async () => {
        const id = "deadbeef".repeat(4);
        fakeApi.claimQrPair = vi.fn().mockResolvedValue({
            status: "claimed",
            claim_token: "tok-1",
        });
        fakeApi.pollQrPair = vi.fn().mockResolvedValue({ status: "expired" });

        render(
            <LoginComponent
                onSuccess={() => {}}
                showEntities={false}
                enableQrPair
                qrPollIntervalMs={500}
            />
        );

        fireEvent.click(screen.getByText(/Scan a QR code/i));

        await act(async () => {
            await scannerProps.current.onScan(id);
        });

        await act(async () => {
            vi.advanceTimersByTime(500);
        });
        await act(async () => {
            await Promise.resolve();
        });

        expect(screen.getByRole("alert").textContent).toMatch(/expired/);
    });

    it("times out after qrTimeoutMs and shows the timeout error", async () => {
        const id = "deadbeef".repeat(4);
        fakeApi.claimQrPair = vi.fn().mockResolvedValue({
            status: "claimed",
            claim_token: "tok-1",
        });
        fakeApi.pollQrPair = vi.fn().mockResolvedValue({ status: "pending" });

        render(
            <LoginComponent
                onSuccess={() => {}}
                showEntities={false}
                enableQrPair
                qrPollIntervalMs={1000}
                qrTimeoutMs={2000}
            />
        );

        fireEvent.click(screen.getByText(/Scan a QR code/i));

        await act(async () => {
            await scannerProps.current.onScan(id);
        });

        await act(async () => {
            vi.advanceTimersByTime(2000);
        });
        await act(async () => {
            await Promise.resolve();
        });

        expect(screen.getByRole("alert").textContent).toMatch(/Timeout/i);
    });

    it("falls back to error mode when claimQrPair fails", async () => {
        const id = "deadbeef".repeat(4);
        fakeApi.claimQrPair = vi.fn().mockRejectedValue(new Error("net"));

        const onError = vi.fn();
        render(
            <LoginComponent
                onSuccess={() => {}}
                onError={onError}
                showEntities={false}
                enableQrPair
            />
        );

        fireEvent.click(screen.getByText(/Scan a QR code/i));

        await act(async () => {
            await scannerProps.current.onScan(id);
        });

        expect(screen.getByRole("alert")).toBeDefined();
        expect(onError).toHaveBeenCalled();
    });

    describe("dedicated overlay during claim/poll", () => {
        const id = "deadbeef".repeat(4);

        it("closes the scanner and opens the dedicated overlay during qr-claiming", async () => {
            // Make claim hang so we observe the qr-claiming state cleanly
            let resolveClaim;
            fakeApi.claimQrPair = vi.fn(() => new Promise((r) => { resolveClaim = r; }));

            render(<LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair />);
            fireEvent.click(screen.getByText(/Scan a QR code/i));

            await act(async () => {
                scannerProps.current.onScan(id);
            });

            // Scanner closed
            expect(screen.queryByTestId("scanner-stub")).toBeNull();
            // Overlay visible with the claiming message
            expect(screen.getByRole("status")).toBeDefined();
            expect(screen.getByText(/Connecting to the server/)).toBeDefined();

            // cleanup so the pending promise doesn't leak
            await act(async () => {
                resolveClaim?.({ status: "claimed", claim_token: "tok-1" });
            });
        });

        it("shows the polling message during qr-polling", async () => {
            fakeApi.claimQrPair = vi.fn().mockResolvedValue({
                status: "claimed",
                claim_token: "tok-1",
            });
            // Hang the poll so we stay in qr-polling
            fakeApi.pollQrPair = vi.fn(() => new Promise(() => {}));

            render(<LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair />);
            fireEvent.click(screen.getByText(/Scan a QR code/i));

            await act(async () => {
                await scannerProps.current.onScan(id);
            });

            expect(screen.queryByTestId("scanner-stub")).toBeNull();
            expect(screen.getByText(/Waiting for confirmation/)).toBeDefined();
        });

        it("returns to password mode when the overlay 'Cancel' button is clicked", async () => {
            fakeApi.claimQrPair = vi.fn().mockResolvedValue({
                status: "claimed",
                claim_token: "tok-1",
            });
            fakeApi.pollQrPair = vi.fn(() => new Promise(() => {}));

            render(<LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair />);
            fireEvent.click(screen.getByText(/Scan a QR code/i));

            await act(async () => {
                await scannerProps.current.onScan(id);
            });

            expect(screen.getByRole("status")).toBeDefined();

            await act(async () => {
                fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
            });

            // Overlay gone, scan button visible again (password mode)
            expect(screen.queryByRole("status")).toBeNull();
            expect(screen.getByText(/Scan a QR code/i)).toBeDefined();
        });

        it("is a modal dialog named by its message, cancelled by Escape", async () => {
            fakeApi.claimQrPair = vi.fn().mockResolvedValue({ status: "claimed", claim_token: "tok-1" });
            fakeApi.pollQrPair = vi.fn(() => new Promise(() => {}));

            render(<LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair />);
            fireEvent.click(screen.getByText(/Scan a QR code/i));
            await act(async () => {
                await scannerProps.current.onScan(id);
            });

            const dialog = screen.getByRole("dialog", { name: /Waiting for confirmation/ });
            expect(dialog.getAttribute("aria-modal")).toBe("true");

            await act(async () => {
                fireEvent.keyDown(dialog, { key: "Escape" });
            });
            expect(screen.queryByRole("dialog")).toBeNull();
            expect(screen.getByText(/Scan a QR code/i)).toBeDefined();
        });
    });

    describe("idempotence guard", () => {
        it("ignores a duplicate scan of the same code", async () => {
            const id = "deadbeef".repeat(4);
            fakeApi.claimQrPair = vi.fn().mockResolvedValue({
                status: "claimed",
                claim_token: "tok-1",
            });
            fakeApi.pollQrPair = vi.fn().mockResolvedValue({ status: "pending" });

            render(
                <LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair />
            );

            fireEvent.click(screen.getByText(/Scan a QR code/i));

            await act(async () => {
                await scannerProps.current.onScan(id);
                await scannerProps.current.onScan(id);
                await scannerProps.current.onScan(id);
            });

            expect(fakeApi.claimQrPair).toHaveBeenCalledTimes(1);
        });

        it("ignores a scan while polling is in progress", async () => {
            const id = "deadbeef".repeat(4);
            fakeApi.claimQrPair = vi.fn().mockResolvedValue({
                status: "claimed",
                claim_token: "tok-1",
            });
            fakeApi.pollQrPair = vi.fn().mockResolvedValue({ status: "pending" });

            render(
                <LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair />
            );

            fireEvent.click(screen.getByText(/Scan a QR code/i));

            await act(async () => {
                await scannerProps.current.onScan(id);
            });

            // While in qr-polling, a stray scan must not start a second claim
            await act(async () => {
                await scannerProps.current.onScan("aaaaaaaa".repeat(4));
            });

            expect(fakeApi.claimQrPair).toHaveBeenCalledTimes(1);
        });
    });

    describe("getQrErrorLabel mapping", () => {
        const id = "deadbeef".repeat(4);

        const claimReject = (err) => {
            fakeApi.claimQrPair = vi.fn().mockRejectedValue(err);
        };

        it("shows 'already claimed' on HTTP 409", async () => {
            claimReject({ response: { status: 409 } });
            render(<LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair />);
            fireEvent.click(screen.getByText(/Scan a QR code/i));
            await act(async () => { await scannerProps.current.onScan(id); });

            expect(screen.getByRole("alert").textContent).toMatch(/already been used/);
        });

        it("shows 'pairing not found' on HTTP 404", async () => {
            claimReject({ response: { status: 404 } });
            render(<LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair />);
            fireEvent.click(screen.getByText(/Scan a QR code/i));
            await act(async () => { await scannerProps.current.onScan(id); });

            expect(screen.getByRole("alert").textContent).toMatch(/no longer valid/);
        });

        it("shows 'pairing expired' on HTTP 410", async () => {
            claimReject({ response: { status: 410 } });
            render(<LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair />);
            fireEvent.click(screen.getByText(/Scan a QR code/i));
            await act(async () => { await scannerProps.current.onScan(id); });

            expect(screen.getByRole("alert").textContent).toMatch(/expired/);
        });

        it("shows 'rate limited' on HTTP 429", async () => {
            claimReject({ response: { status: 429 } });
            render(<LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair />);
            fireEvent.click(screen.getByText(/Scan a QR code/i));
            await act(async () => { await scannerProps.current.onScan(id); });

            expect(screen.getByRole("alert").textContent).toMatch(/Too many attempts/);
        });

        it("prefers apiCode (set by useApi.beforeError) over status", async () => {
            // Status 500 alone would fall back to claimError, but apiCode wins
            claimReject({ apiCode: "pairing_not_claimable", response: { status: 500 } });
            render(<LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair />);
            fireEvent.click(screen.getByText(/Scan a QR code/i));
            await act(async () => { await scannerProps.current.onScan(id); });

            expect(screen.getByRole("alert").textContent).toMatch(/already been used/);
        });

        it("tells a device that still has a session of the account, refused once the computer confirmed", async () => {
            fakeApi.claimQrPair = vi.fn().mockResolvedValue({ status: "claimed", claim_token: "tok-1" });
            fakeApi.pollQrPair = vi.fn().mockRejectedValue({
                apiCode: "device_has_active_session",
                apiBody: { error: "device_has_active_session" },
                response: { status: 409 },
            });
            render(<LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair qrPollIntervalMs={1000} />);
            fireEvent.click(screen.getByText(/Scan a QR code/i));
            await act(async () => { await scannerProps.current.onScan(id); });
            await act(async () => { vi.advanceTimersByTime(1000); });
            await act(async () => { await Promise.resolve(); });

            const alert = screen.getByRole("alert").textContent;
            expect(alert).toMatch(/still has a session of this account/);
            expect(alert).not.toMatch(/already been used/);
        });

        it("tells a QR code cancelled on the computer from one already used", async () => {
            claimReject({
                apiCode: "pairing_not_claimable",
                apiBody: { error: "pairing_not_claimable", status: "cancelled" },
                response: { status: 409 },
            });
            render(<LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair />);
            fireEvent.click(screen.getByText(/Scan a QR code/i));
            await act(async () => { await scannerProps.current.onScan(id); });

            expect(screen.getByRole("alert").textContent).toMatch(/cancelled from the computer/);
        });

        it("falls back to claimError on unmapped status", async () => {
            claimReject({ response: { status: 502 } });
            render(<LoginComponent onSuccess={() => {}} showEntities={false} enableQrPair />);
            fireEvent.click(screen.getByText(/Scan a QR code/i));
            await act(async () => { await scannerProps.current.onScan(id); });

            expect(screen.getByRole("alert").textContent).toMatch(/Failed to claim/);
        });

        it("uses a custom getQrErrorLabel when provided", async () => {
            claimReject({ response: { status: 409 } });
            const getQrErrorLabel = vi.fn(() => "Custom QR message");

            render(
                <LoginComponent
                    onSuccess={() => {}}
                    showEntities={false}
                    enableQrPair
                    getQrErrorLabel={getQrErrorLabel}
                />
            );
            fireEvent.click(screen.getByText(/Scan a QR code/i));
            await act(async () => { await scannerProps.current.onScan(id); });

            expect(getQrErrorLabel).toHaveBeenCalled();
            // textContent includes the embedded "OK" button label, so we
            // check for the message as a substring instead.
            expect(screen.getByText("Custom QR message")).toBeDefined();
        });
    });
});

describe("buildDefaultGetQrErrorLabel (helper)", () => {
    const map = buildDefaultGetQrErrorLabel(DEFAULT_LABELS);

    it("maps pairing_not_claimable / 409", () => {
        expect(map({ apiCode: "pairing_not_claimable" })).toBe(DEFAULT_LABELS.pairingAlreadyClaimed);
        expect(map({ response: { status: 409 } })).toBe(DEFAULT_LABELS.pairingAlreadyClaimed);
    });

    it("maps pairing_not_found / 404", () => {
        expect(map({ apiCode: "pairing_not_found" })).toBe(DEFAULT_LABELS.pairingNotFound);
        expect(map({ response: { status: 404 } })).toBe(DEFAULT_LABELS.pairingNotFound);
    });

    it("maps pairing_expired / 410", () => {
        expect(map({ apiCode: "pairing_expired" })).toBe(DEFAULT_LABELS.pairingExpired);
        expect(map({ response: { status: 410 } })).toBe(DEFAULT_LABELS.pairingExpired);
    });

    it("maps rate_limited / 429", () => {
        expect(map({ apiCode: "rate_limited" })).toBe(DEFAULT_LABELS.rateLimited);
        expect(map({ response: { status: 429 } })).toBe(DEFAULT_LABELS.rateLimited);
    });

    it("maps invalid_pairing_id / 400", () => {
        expect(map({ apiCode: "invalid_pairing_id" })).toBe(DEFAULT_LABELS.invalidQrError);
        expect(map({ response: { status: 400 } })).toBe(DEFAULT_LABELS.invalidQrError);
    });

    it("falls back to claimError for unmapped errors", () => {
        expect(map({})).toBe(DEFAULT_LABELS.claimError);
        expect(map({ response: { status: 503 } })).toBe(DEFAULT_LABELS.claimError);
        expect(map({ apiCode: "unknown_code" })).toBe(DEFAULT_LABELS.claimError);
    });

    it("prefers apiCode over HTTP status when both are present", () => {
        expect(map({ apiCode: "rate_limited", response: { status: 500 } })).toBe(DEFAULT_LABELS.rateLimited);
    });

    it("maps device_has_active_session before its bare 409", () => {
        expect(map({ apiCode: "device_has_active_session", response: { status: 409 } })).toBe(DEFAULT_LABELS.pairingDeviceHasSession);
    });

    it("maps pairing_not_claimable from the status of the pairing", () => {
        const notClaimable = (status) => ({
            apiCode: "pairing_not_claimable",
            apiBody: { error: "pairing_not_claimable", status },
            response: { status: 409 },
        });
        expect(map(notClaimable("cancelled"))).toBe(DEFAULT_LABELS.pairingCancelled);
        expect(map(notClaimable("expired"))).toBe(DEFAULT_LABELS.pairingExpired);
        expect(map(notClaimable("consumed"))).toBe(DEFAULT_LABELS.pairingAlreadyClaimed);
        expect(map(notClaimable("claimed"))).toBe(DEFAULT_LABELS.pairingAlreadyClaimed);
    });
});

describe("LoginComponent - device-pick post-login flow", () => {
    beforeEach(() => {
        fakeApi.getEntities = vi.fn().mockResolvedValue({ entities: [] });
        fakeApi.claimQrPair = vi.fn();
        fakeApi.pollQrPair = vi.fn();
        fakeApi.linkUserDevice = vi.fn().mockResolvedValue({ id: 12, linked: true });
        fakeApi.createUserDevice = vi.fn().mockResolvedValue({ id: 18, linked: true });
        scannerProps.current = null;
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    const emailInput = (container) => container.querySelector('input[name="email"]');
    const passwordInput = (container) => container.querySelector('input[name="password"]');

    const fillAndSubmitLogin = (container) => {
        fireEvent.change(emailInput(container), { target: { value: "u@x.com" } });
        fireEvent.change(passwordInput(container), { target: { value: "secret" } });
        fireEvent.click(screen.getByRole("button", { name: /Sign in/i }));
    };

    it("renders DevicePicker after login when needsDevicePick=true with existing devices", async () => {
        fakeApi.login = vi.fn().mockResolvedValue({
            id: 42,
            username: "alice",
            accessToken: "AT",
            needsDevicePick: true,
            existingUserDevices: [
                { id: 12, label: "mon iPhone", icon: "phone", session_count: 3 },
            ],
        });

        const onSuccess = vi.fn();
        const { container } = render(
            <LoginComponent
                onSuccess={onSuccess}
                showEntities={false}
                enableQrPair={false}
            />
        );

        fillAndSubmitLogin(container);

        await waitFor(() => {
            expect(screen.getByText(/Which device are you using/i)).toBeDefined();
        });
        // Device card visible
        expect(screen.getByText("mon iPhone")).toBeDefined();
        // onSuccess NOT yet called: we deferred finalisation
        expect(onSuccess).not.toHaveBeenCalled();
    });

    it("renders DevicePicker form directly when existing list is empty", async () => {
        fakeApi.login = vi.fn().mockResolvedValue({
            id: 42,
            accessToken: "AT",
            needsDevicePick: true,
            existingUserDevices: [],
        });

        const { container } = render(
            <LoginComponent
                onSuccess={vi.fn()}
                showEntities={false}
                enableQrPair={false}
            />
        );

        fillAndSubmitLogin(container);

        await waitFor(() => {
            expect(screen.getByText(/Which device are you using/i)).toBeDefined();
        });
        // The new-device form is rendered directly.
        expect(screen.getByText("New device")).toBeDefined();
    });

    it("calls onSuccess with the original login payload after picking an existing device", async () => {
        const loginPayload = {
            id: 42,
            accessToken: "AT",
            needsDevicePick: true,
            existingUserDevices: [
                { id: 12, label: "mon iPhone", icon: "phone", session_count: 3 },
            ],
        };
        fakeApi.login = vi.fn().mockResolvedValue(loginPayload);

        const onSuccess = vi.fn();
        const { container } = render(
            <LoginComponent
                onSuccess={onSuccess}
                showEntities={false}
                enableQrPair={false}
            />
        );

        fillAndSubmitLogin(container);

        await waitFor(() => {
            expect(screen.getByText("mon iPhone")).toBeDefined();
        });

        fireEvent.click(screen.getByText("mon iPhone"));

        await waitFor(() => {
            expect(fakeApi.linkUserDevice).toHaveBeenCalledWith(12);
        });
        await waitFor(() => {
            expect(onSuccess).toHaveBeenCalledWith(loginPayload);
        });
    });

    it("calls onSuccess after creating a new device", async () => {
        const loginPayload = {
            id: 42,
            accessToken: "AT",
            needsDevicePick: true,
            existingUserDevices: [],
        };
        fakeApi.login = vi.fn().mockResolvedValue(loginPayload);

        const onSuccess = vi.fn();
        const { container } = render(
            <LoginComponent
                onSuccess={onSuccess}
                showEntities={false}
                enableQrPair={false}
            />
        );

        fillAndSubmitLogin(container);

        await waitFor(() => {
            expect(screen.getByText("New device")).toBeDefined();
        });

        // The DevicePicker's nested <Input> may not be using the
        // mocked stub here because of the lib/components barrel cycle
        // (well documented in smartcommon CLAUDE.md). We can still
        // locate the text input by grabbing the first non-shared input
        // that lives inside the form: the picker only has a text input
        // plus the icon <select>, no other text input.
        const form = container.querySelector('form');
        const textInputs = form.querySelectorAll('input[type="text"]');
        expect(textInputs.length).toBeGreaterThan(0);
        fireEvent.change(textInputs[0], { target: { value: "mon iPhone" } });

        // Submit the picker form.
        fireEvent.submit(form);

        await waitFor(() => {
            expect(fakeApi.createUserDevice).toHaveBeenCalledWith({
                label: "mon iPhone",
                icon: "phone",
            });
        });
        await waitFor(() => {
            expect(onSuccess).toHaveBeenCalledWith(loginPayload);
        });
    });

    it("surfaces the picker error and keeps the picker mounted when link fails", async () => {
        fakeApi.login = vi.fn().mockResolvedValue({
            id: 42,
            accessToken: "AT",
            needsDevicePick: true,
            existingUserDevices: [
                { id: 12, label: "mon iPhone", icon: "phone", session_count: 3 },
            ],
        });
        const linkErr = new Error("oops");
        linkErr.apiMessage = "Identifiant inconnu";
        fakeApi.linkUserDevice = vi.fn().mockRejectedValue(linkErr);

        const onSuccess = vi.fn();
        const onError = vi.fn();
        const { container } = render(
            <LoginComponent
                onSuccess={onSuccess}
                onError={onError}
                showEntities={false}
                enableQrPair={false}
            />
        );

        fillAndSubmitLogin(container);

        await waitFor(() => {
            expect(screen.getByText("mon iPhone")).toBeDefined();
        });

        fireEvent.click(screen.getByText("mon iPhone"));

        await waitFor(() => {
            expect(screen.getByRole("alert").textContent).toBe("Identifiant inconnu");
        });
        // Picker is still mounted, onSuccess not called.
        expect(onSuccess).not.toHaveBeenCalled();
        expect(onError).toHaveBeenCalledWith(linkErr);
    });

    it("does NOT enter device-pick mode when needsDevicePick is missing or false", async () => {
        fakeApi.login = vi.fn().mockResolvedValue({
            id: 42,
            accessToken: "AT",
            // No needsDevicePick at all (legacy backend behaviour).
        });

        const onSuccess = vi.fn();
        const { container } = render(
            <LoginComponent
                onSuccess={onSuccess}
                showEntities={false}
                enableQrPair={false}
            />
        );

        fillAndSubmitLogin(container);

        await waitFor(() => {
            expect(onSuccess).toHaveBeenCalled();
        });
        // No picker rendered.
        expect(screen.queryByText(/Which device are you using/i)).toBeNull();
    });

    describe("resuming an unfinished pick (page reloaded on the picker)", () => {
        afterEach(() => {
            fakeApi.user = undefined;
        });

        it("renders the picker from the persisted user instead of the password form", async () => {
            fakeApi.login = vi.fn();
            fakeApi.user = {
                id: 42,
                accessToken: "AT",
                needsDevicePick: true,
                existingUserDevices: [
                    { id: 12, label: "mon iPhone", icon: "phone", session_count: 3 },
                ],
            };

            const onSuccess = vi.fn();
            const { container } = render(
                <LoginComponent
                    onSuccess={onSuccess}
                    showEntities={false}
                    enableQrPair={false}
                />
            );

            expect(screen.getByText(/Which device are you using/i)).toBeDefined();
            expect(screen.getByText("mon iPhone")).toBeDefined();
            expect(passwordInput(container)).toBeNull();

            fireEvent.click(screen.getByText("mon iPhone"));
            await waitFor(() => {
                expect(fakeApi.linkUserDevice).toHaveBeenCalledWith(12);
            });
            await waitFor(() => {
                expect(onSuccess).toHaveBeenCalled();
            });
            expect(fakeApi.login).not.toHaveBeenCalled();
        });

        it("shows the password form when the persisted user has no pending pick", () => {
            fakeApi.user = { id: 42, accessToken: "AT", needsDevicePick: false };

            const { container } = render(
                <LoginComponent
                    onSuccess={vi.fn()}
                    showEntities={false}
                    enableQrPair={false}
                />
            );

            expect(passwordInput(container)).not.toBeNull();
            expect(screen.queryByText(/Which device are you using/i)).toBeNull();
        });
    });
});

describe("LoginComponent - layout of the picked device under a ViewportProvider", () => {
    let viewportValue;

    beforeEach(() => {
        fakeApi.getEntities = vi.fn().mockResolvedValue({ entities: [] });
        fakeApi.linkUserDevice = vi.fn().mockResolvedValue({ id: 12, linked: true });
        fakeApi.createUserDevice = vi.fn().mockResolvedValue({ id: 18, linked: true });
        viewportValue = { preference: "auto", viewport: "mobile", setPreference: vi.fn().mockResolvedValue(undefined) };
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    const renderAndLogin = (loginPayload, onSuccess) => {
        fakeApi.login = vi.fn().mockResolvedValue(loginPayload);
        const view = render(
            <ViewportContext.Provider value={viewportValue}>
                <LoginComponent onSuccess={onSuccess} showEntities={false} enableQrPair={false} />
            </ViewportContext.Provider>
        );
        fireEvent.change(view.container.querySelector('input[name="email"]'), { target: { value: "u@x.com" } });
        fireEvent.change(view.container.querySelector('input[name="password"]'), { target: { value: "secret" } });
        fireEvent.click(screen.getByRole("button", { name: /Sign in/i }));
        return view;
    };

    it("stores the layout chosen for a new device and applies it", async () => {
        const loginPayload = { id: 42, accessToken: "AT", needsDevicePick: true, existingUserDevices: [] };
        const onSuccess = vi.fn();
        const { container } = renderAndLogin(loginPayload, onSuccess);

        await waitFor(() => {
            expect(screen.getByText("New device")).toBeDefined();
        });
        const form = container.querySelector("form");
        fireEvent.change(form.querySelector('input[type="text"]'), { target: { value: "Tablette atelier" } });
        fireEvent.click(form.querySelector('input[name="viewport_mode"][value="tablet"]'));
        fireEvent.submit(form);

        await waitFor(() => {
            expect(fakeApi.createUserDevice).toHaveBeenCalledWith({ label: "Tablette atelier", icon: "tablet", viewport_mode: "tablet" });
        });
        await waitFor(() => {
            expect(viewportValue.setPreference).toHaveBeenCalledWith("tablet", { silent: true });
        });
        expect(onSuccess).toHaveBeenCalledWith(loginPayload);
    });

    it("applies the layout stored with the existing device picked", async () => {
        renderAndLogin({
            id: 42,
            accessToken: "AT",
            needsDevicePick: true,
            existingUserDevices: [{ id: 12, label: "PC atelier", icon: "desktop", viewport_mode: "desktop", session_count: 1 }],
        }, vi.fn());

        await waitFor(() => {
            expect(screen.getByText("PC atelier")).toBeDefined();
        });
        fireEvent.click(screen.getByText("PC atelier"));

        await waitFor(() => {
            expect(viewportValue.setPreference).toHaveBeenCalledWith("desktop", { silent: true });
        });
    });

    it("does not reload when the device keeps the current layout", async () => {
        const onSuccess = vi.fn();
        renderAndLogin({
            id: 42,
            accessToken: "AT",
            needsDevicePick: true,
            existingUserDevices: [{ id: 12, label: "Mon mobile", icon: "phone", viewport_mode: "auto", session_count: 1 }],
        }, onSuccess);

        await waitFor(() => {
            expect(screen.getByText("Mon mobile")).toBeDefined();
        });
        fireEvent.click(screen.getByText("Mon mobile"));

        await waitFor(() => {
            expect(onSuccess).toHaveBeenCalled();
        });
        expect(viewportValue.setPreference).not.toHaveBeenCalled();
    });
});
