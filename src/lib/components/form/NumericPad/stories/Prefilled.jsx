import { useState } from "react";

import { setDefaultStory } from "../../../../../storybook";

import { NumericPad } from "../";

const PrefilledNumericPad = (args) => {
    const [value, setValue] = useState(args.value);
    const [prefilled, setPrefilled] = useState(true);
    const handleChange = (next) => {
        setValue(next);
        setPrefilled(false);
    };
    return <NumericPad {...args} value={value} prefilled={prefilled} onChange={handleChange} />;
};

export const Prefilled = setDefaultStory({
    args: {
        value: "86,40",
        mode: "decimal",
        label: "Amount (type to replace the total)",
    },
    code: `
        import { NumericPad } from "@cap-rel/smartcommon";

        const [value, setValue] = useState("86,40");
        const [prefilled, setPrefilled] = useState(true);

        <NumericPad
            value={value}
            prefilled={prefilled}
            onChange={(next) => {
                setValue(next);
                setPrefilled(false);
            }}
            mode="decimal"
        />
    `,
});

Prefilled.render = (args) => <PrefilledNumericPad {...args} />;
