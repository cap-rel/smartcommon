import { extendTailwindMerge } from 'tailwind-merge'

// The theme (assets/styles/theme.css) adds `app-*` tokens on top of the
// Tailwind scales. tailwind-merge does not read the theme: each token must be
// declared in the group it belongs to, otherwise it is misfiled (font-app-*
// was taken for a font family, so `font-app-semibold font-mono` lost the
// weight) or never conflicts (`size-app-md size-4` kept both). A new token in
// theme.css needs its line here.

const spacing = [
    "p", "pb", "pe", "pl", "pr", "ps", "pt", "px", "py",
    "m", "mb", "me", "ml", "mr", "ms", "mt", "mx", "my",
    "gap", "gap-x", "gap-y",
    "space-x", "space-y",
    "bottom", "left", "top", "right",
    "inset", "inset-x", "inset-y",
    "size",
    "w", "min-w", "max-w",
    "h", "min-h", "max-h"
];

const spacingVariables = ["app-xxs", "app-xs", "app-sm", "app-base", "app-md", "app-lg", "app-xl"];

const mergedSpacing = Object.fromEntries(spacing.map(type => [type, spacingVariables.map(variable => `${type}-${variable}`)]));

const radius = [
    "rounded",
    "rounded-l",
    "rounded-r",
    "rounded-b", "rounded-br", "rounded-bl",
    "rounded-t", "rounded-tr", "rounded-tl",
    "rounded-e", "rounded-ee", "rounded-es",
    "rounded-s", "rounded-se", "rounded-ss"
];

const radiusVariables = ["app-base", "app-md", "app-lg", "app-xl"];

const mergedRadius = Object.fromEntries(radius.map(type => [type, radiusVariables.map(variable => `${type}-${variable}`)]));

export const twMerge = extendTailwindMerge({
    extend: {
        classGroups: {
            ...mergedSpacing,
            ...mergedRadius,
            "font-size": [
                "text-app-xxs",
                "text-app-xs",
                "text-app-sm",
                "text-app-base",
                "text-app-md",
                "text-app-lg",
                "text-app-xl",
                "text-app-2xl",
                "text-app-3xl",
                "text-app-4xl",
                "text-app-5xl",
                "text-app-6xl",
            ],
            "font-weight": [
                "font-app-base",
                "font-app-medium",
                "font-app-semibold",
                "font-app-bold",
            ],
        }
    }
})
