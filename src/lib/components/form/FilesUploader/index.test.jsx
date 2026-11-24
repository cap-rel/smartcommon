import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import { FilesUploader } from "./index";
import { fr } from "lib/locales";

const star = (container) => container.querySelector("label")?.parentElement?.querySelector("[class*='star-test']");

describe("FilesUploader - Label slots", () => {
    it("styles the required star through starProps", () => {
        const { container } = render(
            <FilesUploader label="Pièces jointes" required starProps={{ className: "star-test" }} />
        );
        expect(star(container)).toBeTruthy();
    });

    it("still accepts the former requiredStarProps name", () => {
        const { container } = render(
            <FilesUploader label="Pièces jointes" required requiredStarProps={{ className: "star-test" }} />
        );
        expect(star(container)).toBeTruthy();
    });

    it("styles the label container through labelContainerProps", () => {
        const { container } = render(
            <FilesUploader label="Pièces jointes" labelContainerProps={{ className: "label-row-test" }} />
        );
        expect(container.querySelector(".label-row-test")).toBeTruthy();
    });
});

describe("FilesUploader - import, retake and reimport", () => {
    let urls;

    beforeEach(() => {
        urls = 0;
        vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:file-${++urls}`);
        vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    });

    afterEach(() => vi.restoreAllMocks());

    const fileInput = (container) => container.querySelector("input[type='file']");
    const pick = (container, name) => {
        const input = fileInput(container);
        fireEvent.change(input, { target: { files: name ? [new File(["x"], name, { type: "application/pdf" })] : [] } });
        return input;
    };

    it("adds the picked file, in English by default", () => {
        const { container } = render(<FilesUploader multiple />);

        pick(container, "devis.pdf");

        expect(screen.getByRole("button", { name: "Replace devis" })).toBeTruthy();
        expect(screen.getByText("Import files")).toBeTruthy();
    });

    it("empties the input so the same file can be picked again", () => {
        const { container } = render(<FilesUploader multiple />);

        const input = pick(container, "devis.pdf");
        expect(input.value).toBe("");
        pick(container, "devis.pdf");

        expect(screen.getAllByRole("button", { name: "Replace devis" })).toHaveLength(2);
    });

    it("ignores a picker closed without a file", () => {
        const onValueChange = vi.fn();
        const { container } = render(<FilesUploader multiple value={[]} onValueChange={onValueChange} />);

        pick(container, null);

        expect(onValueChange).not.toHaveBeenCalled();
    });

    it("replaces a file in place and keeps its title", () => {
        const onValueChange = vi.fn();
        const value = [
            { url: "blob:a", type: "application/pdf", title: "Devis signé", description: "v1" },
            { url: "blob:b", type: "application/pdf", title: "Facture", description: "" },
        ];
        const { container } = render(<FilesUploader multiple value={value} onValueChange={onValueChange} />);
        const click = vi.spyOn(fileInput(container), "click").mockImplementation(() => {});

        fireEvent.click(screen.getByRole("button", { name: "Replace Devis signé" }));
        expect(click).toHaveBeenCalled();
        pick(container, "scan.pdf");

        expect(onValueChange.mock.lastCall[0]).toEqual([
            { url: "blob:file-1", type: "application/pdf", title: "Devis signé", description: "v1" },
            value[1],
        ]);
        expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:a");
    });

    it("deletes a file through its named button", () => {
        const onValueChange = vi.fn();
        render(<FilesUploader multiple value={[{ url: "blob:a", type: "", title: "Devis", description: "" }]} onValueChange={onValueChange} />);

        fireEvent.click(screen.getByRole("button", { name: "Delete Devis" }));

        expect(onValueChange.mock.lastCall[0]).toEqual([]);
    });

    it("neither picks, replaces nor deletes when read-only", () => {
        render(<FilesUploader multiple readOnly value={[{ url: "blob:a", type: "", title: "Devis", description: "" }]} />);

        expect(screen.getByRole("button", { name: "Replace Devis" }).disabled).toBe(true);
        expect(screen.getByRole("button", { name: "Delete Devis" }).disabled).toBe(true);
        expect(screen.getByText("Import files").closest("button").disabled).toBe(true);
    });

    it("takes its texts from a locale bundle", () => {
        render(<FilesUploader labels={fr.FilesUploader} value={{ url: "blob:a", type: "", title: "", description: "" }} />);

        expect(screen.getByText("Sans titre")).toBeTruthy();
        expect(screen.getByText("Importer des fichiers")).toBeTruthy();
    });
});
