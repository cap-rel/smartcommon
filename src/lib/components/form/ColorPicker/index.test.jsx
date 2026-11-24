import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import { ColorPicker } from "./";

describe("ColorPicker", () => {
    it("wires its label to the color input", () => {
        render(<ColorPicker label="Couleur" />);
        expect(screen.getByLabelText("Couleur").getAttribute("type")).toBe("color");
    });

    it("picks a swatch in one tap", () => {
        const onChange = vi.fn();
        render(<ColorPicker label="Couleur" value="#000000" onChange={onChange} swatches={["#ef4444", { value: "#3b82f6", label: "Bleu" }]} />);

        fireEvent.click(screen.getByRole("button", { name: "Pick color Bleu" }));

        expect(onChange.mock.lastCall[0]).toBe("#3b82f6");
    });

    it("marks the swatch of the current color, whatever its case", () => {
        render(<ColorPicker value="#EF4444" onChange={() => {}} swatches={["#ef4444", "#3b82f6"]} />);

        expect(screen.getByRole("button", { name: "Pick color #ef4444" }).getAttribute("aria-pressed")).toBe("true");
        expect(screen.getByRole("button", { name: "Pick color #3b82f6" }).getAttribute("aria-pressed")).toBe("false");
    });

    it("does not pick a swatch when read-only", () => {
        const onChange = vi.fn();
        render(<ColorPicker readOnly value="#000000" onChange={onChange} swatches={["#ef4444"]} />);

        const swatch = screen.getByRole("button", { name: "Pick color #ef4444" });
        expect(swatch.disabled).toBe(true);
        fireEvent.click(swatch);
        expect(onChange).not.toHaveBeenCalled();
    });

    it("updates an uncontrolled field from a swatch", () => {
        render(<ColorPicker label="Couleur" defaultValue="#000000" swatches={["#ef4444"]} />);

        fireEvent.click(screen.getByRole("button", { name: "Pick color #ef4444" }));

        expect(screen.getByLabelText("Couleur").value).toBe("#ef4444");
    });
});
