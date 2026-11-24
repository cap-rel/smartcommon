import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

import { Input } from "./";

const plus = () => screen.getByRole("button", { name: "Increase" });
const minus = () => screen.getByRole("button", { name: "Decrease" });

describe("Input - stepper", () => {
    it("adds a string step as a number, not by concatenation", () => {
        const onChange = vi.fn();
        render(<Input type="number" step="0.5" value={5} onChange={onChange} />);
        fireEvent.click(plus());
        expect(onChange.mock.lastCall[0]).toBe(5.5);
    });

    it("rounds to the decimals of the operands", () => {
        const onChange = vi.fn();
        render(<Input type="number" step={0.1} value={0.2} onChange={onChange} />);
        fireEvent.click(plus());
        expect(onChange.mock.lastCall[0]).toBe(0.3);
    });

    it("keeps the value within min and max", () => {
        const onChange = vi.fn();
        render(<Input type="number" step={5} min={0} max={12} value={10} onChange={onChange} />);
        fireEvent.click(plus());
        expect(onChange.mock.lastCall[0]).toBe(12);
    });

    it("disables the button of a reached bound", () => {
        render(<Input type="number" step={1} min={0} max={3} value={3} onChange={() => {}} />);
        expect(plus().disabled).toBe(true);
        expect(minus().disabled).toBe(false);
    });

    it("starts an empty field from 0, then the bounds apply", () => {
        const onChange = vi.fn();
        render(<Input type="number" step={1} min={2} value={null} onChange={onChange} />);
        fireEvent.click(minus());
        expect(onChange.mock.lastCall[0]).toBe(2);
    });

    it("does not step a read-only field", () => {
        const onChange = vi.fn();
        render(<Input type="number" step={1} readOnly value={1} onChange={onChange} />);
        expect(plus().disabled).toBe(true);
        fireEvent.click(plus());
        expect(onChange).not.toHaveBeenCalled();
    });

    it("steps an uncontrolled field from its default value", () => {
        render(<Input label="Qté" type="number" step={2} defaultValue={1} />);
        fireEvent.click(plus());
        fireEvent.click(plus());
        expect(screen.getByLabelText("Qté").value).toBe("5");
    });
});
