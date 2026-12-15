import { useState } from "react";

import { setDefaultStory } from "../../../../../storybook";

import { NumericPad } from "../";

const ControlledNumericPad = (args) => {
    const [value, setValue] = useState(args.value ?? "0");
    return <NumericPad {...args} value={value} onChange={setValue} />;
};

export const Signed = setDefaultStory({
    args: {
        value: "0",
        mode: "integer",
        signed: true,
        label: "Temperature (°C)",
    },
    code: `
        import { NumericPad } from "@cap-rel/smartcommon";

        const [value, setValue] = useState("0");

        // +/- key in the free cell: "18" <-> "-18"
        <NumericPad
            value={value}
            onChange={setValue}
            mode="integer"
            signed
            label="Temperature (°C)"
        />
    `,
});

Signed.render = (args) => <ControlledNumericPad {...args} />;
