import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";

const { libConfigState } = vi.hoisted(() => ({ libConfigState: {} }));

vi.mock("lib/hooks/global/useLibConfig", () => ({
    useLibConfig: () => libConfigState,
}));

import { requestLogoutConfirmation, notifyWorkKept } from "lib/logout/confirm";
import { LogoutConfirmDialog } from "./index";

const pending = (total, items = []) => ({ total, unknown: false, items });

beforeEach(() => {
    for (const key of Object.keys(libConfigState)) {
        delete libConfigState[key];
    }
    libConfigState.logout = { language: "fr" };
});

describe("LogoutConfirmDialog", () => {
    it("renders nothing until a question comes", () => {
        render(<LogoutConfirmDialog />);
        expect(screen.queryByTestId("logout-confirm-dialog")).toBeNull();
    });

    it("tells how many changes would be lost, in the configured language, and resolves the choice", async () => {
        render(<LogoutConfirmDialog />);

        let answer;
        act(() => {
            answer = requestLogoutConfirmation({
                kind: "logout",
                pending: pending(3, [{ id: "smartcommon.uploads", category: "uploads", count: 3 }]),
            });
        });

        expect((await screen.findByTestId("logout-confirm-message")).textContent).toContain(
            "3 modifications pas encore envoyées seront perdues si vous vous déconnectez maintenant."
        );
        expect((screen.getByTestId("logout-confirm-items")).textContent).toContain("Fichiers en attente d'envoi3");
        expect(screen.queryByTestId("logout-confirm-sync")).toBeNull();

        fireEvent.click(screen.getByTestId("logout-confirm-discard"));
        await expect(answer).resolves.toBe("discard");
        expect(screen.queryByTestId("logout-confirm-dialog")).toBeNull();
    });

    it("cancel keeps the work", async () => {
        libConfigState.logout = { language: () => "de" };
        render(<LogoutConfirmDialog />);
        let answer;
        act(() => {
            answer = requestLogoutConfirmation({ kind: "logout", pending: pending(1) });
        });
        fireEvent.click(await screen.findByText("Abbrechen"));
        await expect(answer).resolves.toBe("cancel");
    });

    it("sends the work first, then lets the logout go on when nothing is left", async () => {
        render(<LogoutConfirmDialog />);
        const sync = vi.fn(async () => pending(0));
        let answer;
        act(() => {
            answer = requestLogoutConfirmation({ kind: "logout", pending: pending(2), canSync: true, sync });
        });

        fireEvent.click(await screen.findByTestId("logout-confirm-sync"));

        await expect(answer).resolves.toBe("discard");
        expect(sync).toHaveBeenCalledTimes(1);
    });

    it("says so when sending did not empty the queue, with the new count", async () => {
        render(<LogoutConfirmDialog />);
        act(() => {
            requestLogoutConfirmation({ kind: "logout", pending: pending(2), canSync: true, sync: async () => pending(1) });
        });

        fireEvent.click(await screen.findByTestId("logout-confirm-sync"));

        expect(await screen.findByTestId("logout-confirm-sync-incomplete")).toBeTruthy();
        await waitFor(() => expect((screen.getByTestId("logout-confirm-message")).textContent).toContain(
            "1 modification pas encore envoyée sera perdue si vous vous déconnectez maintenant."
        ));
    });

    it("names the other account whose work would be erased", async () => {
        render(<LogoutConfirmDialog />);
        act(() => {
            requestLogoutConfirmation({ kind: "otherAccount", pending: pending(2), owner: { userId: "7", username: "alice" } });
        });
        expect((await screen.findByTestId("logout-confirm-message")).textContent).toContain(
            "Cet appareil contient 2 modifications non envoyées du compte alice. Elles seront effacées si vous continuez."
        );
        expect((screen.getByTestId("logout-confirm-discard")).textContent).toContain("Effacer et continuer");
    });

    it("shows the kept-work notice with a single button", async () => {
        render(<LogoutConfirmDialog />);
        act(() => {
            notifyWorkKept(pending(4));
        });
        expect((await screen.findByTestId("logout-confirm-message")).textContent).toContain(
            "4 modifications non envoyées sont conservées sur cet appareil."
        );
        fireEvent.click(screen.getByTestId("logout-confirm-ok"));
        await waitFor(() => expect(screen.queryByTestId("logout-confirm-dialog")).toBeNull());
    });
});
