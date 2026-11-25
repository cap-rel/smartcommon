// @vitest-environment jsdom
// The preview goes through DOMPurify, and DOMPurify 3.5 under happy-dom drops
// the first top-level element ("<h1>a</h1>" becomes "a"); browsers and jsdom
// keep it.
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import { Editor } from "./";
import { fr } from "lib/locales";

describe("Editor - mode buttons follow labels", () => {
    it("names the buttons in English by default", () => {
        render(<Editor label="Notes" />);
        expect(screen.getByRole("button", { name: "Markdown" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Preview" })).toBeTruthy();
    });

    it("takes the texts from a locale bundle", () => {
        render(<Editor label="Notes" labels={fr.Editor} />);
        expect(screen.getByRole("button", { name: "Markdown" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Rendu" })).toBeTruthy();
    });

    it("lets the consumer override one text and keeps the other default", () => {
        render(<Editor label="Notes" labels={{ previewButton: "View" }} />);
        expect(screen.getByRole("button", { name: "View" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Markdown" })).toBeTruthy();
    });
});

describe("Editor - Label slots", () => {
    it("styles the required star through starProps", () => {
        render(<Editor label="Notes" required starProps={{ "data-testid": "star", className: "text-blue-500" }} />);
        expect(screen.getByTestId("star").className).toContain("text-blue-500");
    });

    it("still accepts the former requiredStarProps name", () => {
        render(<Editor label="Notes" required requiredStarProps={{ "data-testid": "star" }} />);
        expect(screen.getByTestId("star").textContent).toBe("*");
    });

    it("applies containerProps and labelProps to the label wrapper", () => {
        render(<Editor label="Notes" containerProps={{ "data-testid": "outer" }} labelProps={{ "data-testid": "label" }} />);
        expect(screen.getByTestId("outer").contains(screen.getByRole("textbox"))).toBe(true);
        expect(screen.getByTestId("label").textContent).toBe("Notes");
    });
});

describe("Editor - textarea id", () => {
    it("wires its label to the textarea", () => {
        render(<Editor label="Notes" />);
        expect(screen.getByLabelText("Notes").tagName).toBe("TEXTAREA");
    });

    it("gives each editor its own textarea id", () => {
        render(<><Editor label="Notes" /><Editor label="Résumé" /></>);
        const ids = screen.getAllByRole("textbox").map((t) => t.id);
        expect(ids[0]).not.toBe(ids[1]);
        expect(ids.every((id) => id && id !== "textarea")).toBe(true);
    });

    it("uses the consumer id for the textarea and its label", () => {
        render(<Editor label="Notes" id="notes" />);
        expect(screen.getByLabelText("Notes").id).toBe("notes");
    });
});

describe("Editor - preview", () => {
    it("styles headings, lists and links of the rendered markdown", () => {
        const { container } = render(<Editor label="Notes" defaultValue={"# Titre\n\n- un"} />);
        const preview = container.querySelector("[data-editor-preview='true']");
        expect(preview.querySelector("h1").textContent).toBe("Titre");
        expect(preview.className).toContain("[&_h1]:text-app-2xl");
        expect(preview.className).toContain("[&_ul]:list-disc");
    });
});

describe("Editor - change callbacks", () => {
    it("reports each change in uncontrolled mode and keeps the text", () => {
        const onValueChange = vi.fn();
        render(<Editor label="Notes" defaultValue="a" onValueChange={onValueChange} />);

        fireEvent.change(screen.getByRole("textbox"), { target: { value: "ab" } });

        expect(onValueChange).toHaveBeenCalledWith("ab");
        expect(screen.getByRole("textbox").value).toBe("ab");
    });

    it("reports each change in controlled mode and leaves the text to the consumer", () => {
        const onValueChange = vi.fn();
        render(<Editor label="Notes" value="a" onValueChange={onValueChange} />);

        fireEvent.change(screen.getByRole("textbox"), { target: { value: "ab" } });

        expect(onValueChange).toHaveBeenCalledWith("ab");
        expect(screen.getByRole("textbox").value).toBe("a");
    });

    it("still calls a raw onChange with the value", () => {
        const onChange = vi.fn();
        render(<Editor label="Notes" onChange={onChange} />);

        fireEvent.change(screen.getByRole("textbox"), { target: { value: "x" } });

        expect(onChange.mock.lastCall[0]).toBe("x");
    });
});
