import process from "node:process";

// Port of the page server of the browser tests, reserved for smartcommon in
// capdoc:PORTS.md. SMARTCOMMON_TEST_PWA_PORT only moves a single run.
const PAGES_PORT = 9810;

export const pagesPort = () => Number(process.env.SMARTCOMMON_TEST_PWA_PORT || PAGES_PORT);
