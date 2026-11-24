import { describe, it, expect } from "vitest";

import { twMerge } from "./index";

describe("twMerge - theme app tokens", () => {
    it.each([
        ["font-bold font-app-semibold", "font-app-semibold"],
        ["font-app-semibold font-bold", "font-bold"],
        ["font-app-bold font-app-medium", "font-app-medium"],
        ["p-app-xs p-2", "p-2"],
        ["rounded-app-md rounded-none", "rounded-none"],
        ["text-app-sm text-lg", "text-lg"],
        ["size-app-md size-4", "size-4"],
        ["space-y-app-xs space-y-2", "space-y-2"],
    ])("resolves the conflict in %j", (input, expected) => {
        expect(twMerge(input)).toBe(expected);
    });

    it.each([
        ["font-app-semibold font-mono"],
        ["text-app-sm text-red-500"],
        ["p-app-xs m-app-xs"],
    ])("keeps the unrelated classes of %j", (input) => {
        expect(twMerge(input)).toBe(input);
    });
});
