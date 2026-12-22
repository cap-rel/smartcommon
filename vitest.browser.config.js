import path from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

const root = path.dirname(fileURLToPath(import.meta.url));

// Browser paths (`npm run test:browser`): each test serves a page with Vite
// and drives it in Chromium with Playwright. Kept out of `npm run test:run`
// (and of the CI test job) because they need a browser:
// `npx playwright install chromium-headless-shell` once per machine.
export default defineConfig({
    test: {
        environment: "node",
        include: ["test/browser/**/*.browser.test.js"],
        testTimeout: 60000,
        hookTimeout: 120000,
        // One page server on the reserved port: files run one after the other.
        fileParallelism: false,
    },
    // The stand-in list server runs in the test process and imports lib/.
    resolve: { alias: { lib: path.join(root, "src/lib") } },
});
