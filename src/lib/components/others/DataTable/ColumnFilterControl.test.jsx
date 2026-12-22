import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { ColumnFilterControl } from "./index";
import { DEFAULT_LABELS } from "./props";

const status = { key: "status", label: "Status", type: "enum" };
const rows = [{ status: "open" }, { status: "closed" }, { status: "open" }];

describe("ColumnFilterControl outside DataTable", () => {
    it("lists the distinct values of the rows and applies the ticked ones", () => {
        const onApply = vi.fn();
        render(<ColumnFilterControl column={status} filters={[]} rows={rows} onApply={onApply} />);
        fireEvent.click(screen.getByRole("button", { name: DEFAULT_LABELS.filterFor("Status") }));
        fireEvent.click(screen.getByRole("checkbox", { name: "open" }));
        expect(onApply).toHaveBeenCalledWith([{ key: "status", op: "in", value: ["open"] }]);
    });

    it("parses a typed filter on Enter with the given labels", () => {
        const onApply = vi.fn();
        render(
            <ColumnFilterControl
                column={{ key: "amount", label: "Montant", type: "amount" }}
                filters={[]}
                onApply={onApply}
                labels={{ filterFor: (name) => `Filtrer ${name}` }}
            />
        );
        const box = screen.getByLabelText("Filtrer Montant");
        fireEvent.change(box, { target: { value: "<50" } });
        fireEvent.keyDown(box, { key: "Enter" });
        expect(onApply).toHaveBeenCalledWith([{ key: "amount", op: "lt", value: 50 }]);
    });

    it("renders nothing for a column left out of the filters", () => {
        const { container } = render(
            <ColumnFilterControl column={{ key: "x", filterable: false }} filters={[]} onApply={() => {}} />
        );
        expect(container.innerHTML).toBe("");
    });
});
