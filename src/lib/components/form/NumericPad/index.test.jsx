import { describe, it, expect, vi } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";

import { NumericPad } from "./";

const findKey = (label) => screen.getByLabelText(label);

describe("NumericPad - basic input", () => {
    it("calls onChange with the typed digit when current value is the placeholder zero", () => {
        const onChange = vi.fn();
        render(<NumericPad value="0" onChange={onChange} />);

        fireEvent.click(findKey("Digit 5"));
        expect(onChange).toHaveBeenCalledWith("5");
    });

    it("appends digits when current value is non-zero", () => {
        const onChange = vi.fn();
        render(<NumericPad value="12" onChange={onChange} />);

        fireEvent.click(findKey("Digit 3"));
        expect(onChange).toHaveBeenCalledWith("123");
    });

    it("renders the placeholder 0 in the display when value is empty", () => {
        const { container } = render(<NumericPad value="" onChange={() => {}} />);
        // Display is the element with aria-live="polite"
        const display = container.querySelector('[aria-live="polite"]');
        expect(display).not.toBeNull();
        expect(display.textContent).toBe("0");
    });
});

describe("NumericPad - decimal mode", () => {
    it("allows a single comma in decimal mode", () => {
        const onChange = vi.fn();
        render(<NumericPad value="5" onChange={onChange} mode="decimal" />);

        fireEvent.click(findKey("Decimal separator"));
        expect(onChange).toHaveBeenCalledWith("5,");
    });

    it("blocks a second comma", () => {
        const onChange = vi.fn();
        render(<NumericPad value="5,2" onChange={onChange} mode="decimal" />);

        fireEvent.click(findKey("Decimal separator"));
        expect(onChange).not.toHaveBeenCalled();
    });

    it("limits decimal places to 2", () => {
        const onChange = vi.fn();
        render(<NumericPad value="5,12" onChange={onChange} mode="decimal" />);

        fireEvent.click(findKey("Digit 3"));
        expect(onChange).not.toHaveBeenCalled();
    });

    it("does not render the comma key in integer mode", () => {
        render(<NumericPad value="0" onChange={() => {}} mode="integer" />);
        expect(screen.queryByLabelText("Decimal separator")).toBeNull();
    });
});

describe("NumericPad - backspace", () => {
    it("removes the last character", () => {
        const onChange = vi.fn();
        render(<NumericPad value="12" onChange={onChange} />);

        fireEvent.click(findKey("Backspace"));
        expect(onChange).toHaveBeenCalledWith("1");
    });

    it("falls back to '0' when emptying the value", () => {
        const onChange = vi.fn();
        render(<NumericPad value="5" onChange={onChange} />);

        fireEvent.click(findKey("Backspace"));
        expect(onChange).toHaveBeenCalledWith("0");
    });
});

describe("NumericPad - confirm button", () => {
    it("is rendered when onConfirm is provided and triggers it with the current value", () => {
        const onConfirm = vi.fn();
        render(
            <NumericPad value="42" onChange={() => {}} onConfirm={onConfirm} />
        );

        fireEvent.click(screen.getByLabelText("Confirm"));
        expect(onConfirm).toHaveBeenCalledWith("42");
    });

    it("is hidden when onConfirm is not provided", () => {
        render(<NumericPad value="42" onChange={() => {}} />);
        expect(screen.queryByLabelText("Confirm")).toBeNull();
    });
});

describe("NumericPad - labels override", () => {
    it("uses provided labels on aria-label", () => {
        render(
            <NumericPad
                value="0"
                onChange={() => {}}
                onConfirm={() => {}}
                labels={{
                    confirm: "Valider",
                    backspace: "Effacer",
                    digit: (k) => `Chiffre ${k}`,
                }}
            />
        );

        expect(screen.getByLabelText("Valider")).toBeTruthy();
        expect(screen.getByLabelText("Effacer")).toBeTruthy();
        expect(screen.getByLabelText("Chiffre 7")).toBeTruthy();
    });
});

describe("NumericPad - custom icons", () => {
    it("renders the supplied backspace and confirm icons", () => {
        render(
            <NumericPad
                value="1"
                onChange={() => {}}
                onConfirm={() => {}}
                backspaceIcon={<span data-testid="custom-back">BACK</span>}
                confirmIcon={<span data-testid="custom-ok">OK</span>}
            />
        );

        expect(screen.getByTestId("custom-back")).toBeTruthy();
        expect(screen.getByTestId("custom-ok")).toBeTruthy();
    });
});

describe("NumericPad - prefilled value", () => {
    it("replaces a pre-filled value with the first digit", () => {
        const onChange = vi.fn();
        render(<NumericPad value="86,40" prefilled onChange={onChange} mode="decimal" />);
        fireEvent.click(findKey("Digit 5"));
        expect(onChange).toHaveBeenCalledWith("5");
    });

    it("starts a decimal value on a comma typed first", () => {
        const onChange = vi.fn();
        render(<NumericPad value="86,40" prefilled onChange={onChange} mode="decimal" />);
        fireEvent.click(findKey("Decimal separator"));
        expect(onChange).toHaveBeenCalledWith("0,");
    });

    it("edits a pre-filled value on backspace", () => {
        const onChange = vi.fn();
        render(<NumericPad value="86,40" prefilled onChange={onChange} mode="decimal" />);
        fireEvent.click(findKey("Backspace"));
        expect(onChange).toHaveBeenCalledWith("86,4");
    });

    it("appends as usual once no longer pre-filled", () => {
        const onChange = vi.fn();
        render(<NumericPad value="5" prefilled={false} onChange={onChange} mode="decimal" />);
        fireEvent.click(findKey("Digit 0"));
        expect(onChange).toHaveBeenCalledWith("50");
    });

    it("marks the displayed value as pre-filled", () => {
        const { container, rerender } = render(<NumericPad value="86,40" prefilled onChange={() => {}} />);
        expect(container.querySelector("[data-prefilled]").getAttribute("data-prefilled")).toBe("true");
        rerender(<NumericPad value="5" onChange={() => {}} />);
        expect(container.querySelector("[data-prefilled]").getAttribute("data-prefilled")).toBe("false");
    });
});

describe("NumericPad - signed mode", () => {
    it("has no sign key unless signed", () => {
        render(<NumericPad value="0" onChange={() => {}} />);
        expect(screen.queryByLabelText("Change sign")).toBeNull();
    });

    it("flips the sign of the value", () => {
        const onChange = vi.fn();
        const { rerender } = render(<NumericPad value="18" onChange={onChange} signed />);
        fireEvent.click(findKey("Change sign"));
        expect(onChange).toHaveBeenLastCalledWith("-18");

        rerender(<NumericPad value="-18" onChange={onChange} signed />);
        fireEvent.click(findKey("Change sign"));
        expect(onChange).toHaveBeenLastCalledWith("18");
    });

    it("takes the sign before the digits", () => {
        const onChange = vi.fn();
        const { rerender } = render(<NumericPad value="0" onChange={onChange} signed />);
        fireEvent.click(findKey("Change sign"));
        expect(onChange).toHaveBeenLastCalledWith("-");

        rerender(<NumericPad value="-" onChange={onChange} signed />);
        fireEvent.click(findKey("Digit 2"));
        expect(onChange).toHaveBeenLastCalledWith("-2");

        rerender(<NumericPad value="-2" onChange={onChange} signed />);
        fireEvent.click(findKey("Digit 0"));
        expect(onChange).toHaveBeenLastCalledWith("-20");
    });

    it("keeps the sign when erasing the digits", () => {
        const onChange = vi.fn();
        const { rerender } = render(<NumericPad value="-5" onChange={onChange} signed />);
        fireEvent.click(findKey("Backspace"));
        expect(onChange).toHaveBeenLastCalledWith("-");

        rerender(<NumericPad value="-" onChange={onChange} signed />);
        fireEvent.click(findKey("Backspace"));
        expect(onChange).toHaveBeenLastCalledWith("0");
    });

    it("keeps the sign when a digit replaces a pre-filled value", () => {
        const onChange = vi.fn();
        render(<NumericPad value="-18" onChange={onChange} signed prefilled />);
        fireEvent.click(findKey("Digit 4"));
        expect(onChange).toHaveBeenLastCalledWith("4");
    });

    it("adds a sign key in decimal mode too", () => {
        const onChange = vi.fn();
        const { rerender } = render(<NumericPad value="-" onChange={onChange} mode="decimal" signed />);
        fireEvent.click(findKey("Decimal separator"));
        expect(onChange).toHaveBeenLastCalledWith("-0,");

        rerender(<NumericPad value="2,5" onChange={onChange} mode="decimal" signed />);
        fireEvent.click(findKey("Change sign"));
        expect(onChange).toHaveBeenLastCalledWith("-2,5");
    });
});
