import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";

import { Navbar } from "./index";

describe("Navbar", () => {
    it("pushes the right buttons to the end when they are alone in the bar", () => {
        const { getByText } = render(<Navbar hideOnScroll={false} right={<button>R</button>} />);

        expect(getByText("R").parentElement.className).toContain("ml-auto");
    });

    it("renders the title between the left and right buttons", () => {
        const { container } = render(
            <Navbar hideOnScroll={false} left={<button>L</button>} title="Clients" right={<button>R</button>} />
        );

        const texts = [...container.querySelector("[data-component='Navbar']").firstChild.children].map((c) => c.textContent);
        expect(texts).toEqual(["L", "Clients", "R"]);
    });
});
