import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";

import { Select } from "./";

const optionOf = (value) => Array.from(screen.getByLabelText("Agence").options).find((o) => o.value === value);

describe("Select - option attributes", () => {
    it("disables an option flagged disabled and leaves the others selectable", () => {
        render(<Select label="Agence" options={[{ value: "a", label: "A" }, { value: "b", label: "B", disabled: true }]} />);

        expect(optionOf("a").disabled).toBe(false);
        expect(optionOf("b").disabled).toBe(true);
    });

    it("puts an option's own props on its <option>, classes merged", () => {
        render(<Select label="Agence" options={[{ value: "a", label: "A", props: { title: "Agence A", "data-code": "A1", className: "italic" } }]} />);

        expect(optionOf("a").getAttribute("title")).toBe("Agence A");
        expect(optionOf("a").getAttribute("data-code")).toBe("A1");
        expect(optionOf("a").className).toContain("italic");
        expect(optionOf("a").className).toContain("truncate");
    });

    it("keeps plain value options working", () => {
        render(<Select label="Agence" options={["x", 2]} />);

        expect(optionOf("x").textContent).toBe("x");
        expect(optionOf("2").disabled).toBe(false);
    });

    it("accepts a still-selected disabled option as a valid value", () => {
        render(<Select label="Agence" value="b" onChange={() => {}} options={[{ value: "a", label: "A" }, { value: "b", label: "B", disabled: true }]} />);

        expect(screen.getByLabelText("Agence").value).toBe("b");
        expect(screen.getByLabelText("Agence").getAttribute("aria-invalid")).not.toBe("true");
    });
});
