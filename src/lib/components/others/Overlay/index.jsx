import { isFunction } from "lodash";

import { useVariantMerger } from "lib/hooks";
import { applyFunctionIfNotNil } from "lib/utils";

import { propTypes } from "./props";

export const Overlay = (props) => {
    const { variantProps, mergeProps } = useVariantMerger("Overlay", props);
    const { isOpen, close, onClick, zIndex = 40 } = variantProps;

    return (
        <div { ...mergeProps("overlay", props => ({
            ...props,
            onClick: e => {
                // close may be absent or false (a popup that must be answered).
                if (isFunction(close)) {
                    close();
                }
                applyFunctionIfNotNil(onClick ?? props.onClick, e);
            },
            "data-component": "Overlay",
            style: { "--z-index": zIndex },
            className: `z-(--z-index) fixed bg-black/50 inset-0 duration-(--medium) ${isOpen ? "opacity-100" : "opacity-0 pointer-events-none"}`
        }))} />
    );
};

Overlay.propTypes = propTypes;
