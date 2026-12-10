import "fake-indexeddb/auto";

import Dexie from "dexie";
import { describe, it, expect, vi } from "vitest";

vi.mock("lib/hooks", () => ({ useApi: () => ({}) }));

describe("outbox start-up", () => {
    it("sets a record left syncing back to pending", async () => {
        // The app was closed while this record was being sent.
        const db = new Dexie("smartcommon-outbox");
        db.version(1).stores({ records: "key, status, kind, createdAt", uploads: "pending_id, resolvedAt" });
        await db.records.put({ key: "k", kind: "t", payload: {}, uploads: {}, status: "syncing", attempts: 0, createdAt: 1, updatedAt: 1 });
        db.close();

        // Imported only now, so the module opens the database seeded above.
        const { getOutboxRecords, OUTBOX_STATUS } = await import("./outbox");

        const [record] = await getOutboxRecords();
        expect(record.status).toBe(OUTBOX_STATUS.PENDING);
    });
});
