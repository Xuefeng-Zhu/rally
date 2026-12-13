import { describe, it, expect, beforeEach } from "vitest";
import { createHmac } from "node:crypto";
import { setKV } from "@/lib/store";
import { MemoryKV } from "@/lib/store/memory";
import { pingRealUser } from "@/lib/telemetry";

beforeEach(() => {
  setKV(new MemoryKV());
  process.env.MS_INGEST_KEY = "test-ingest";
  process.env.MS_PROJECT_ID = "proj-1";
});

describe("Merry Shipmas telemetry", () => {
  it("posts {project_id, channel:'linq', hashed_person_id} with X-MS-Ingest-Key, once per sender, no raw handle", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const f = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response("{}", { status: 200 }); }) as unknown as typeof fetch;
    expect((await pingRealUser("+14155550100", f)).sent).toBe(true);
    expect((await pingRealUser("+14155550100", f)).reason).toBe("sender already counted");
    expect(calls).toHaveLength(1);
    const body = JSON.parse(String(calls[0].init.body));
    const expected = "u_" + createHmac("sha256", "test-ingest").update("proj-1:linq:+14155550100").digest("hex").slice(0, 24);
    expect(body).toEqual({ project_id: "proj-1", channel: "linq", hashed_person_id: expected });
    expect((calls[0].init.headers as Record<string, string>)["X-MS-Ingest-Key"]).toBe("test-ingest");
    expect(calls[0].url).toBe("https://app.merryshipmas.com/api/v1/public/users");
    expect(String(calls[0].init.body)).not.toContain("4155550100");
  });
  it("retries later if the counter endpoint fails", async () => {
    let n = 0;
    const f = (async () => new Response("", { status: n++ === 0 ? 500 : 200 })) as unknown as typeof fetch;
    expect((await pingRealUser("+14155550111", f)).sent).toBe(false);
    expect((await pingRealUser("+14155550111", f)).sent).toBe(true);
  });
  it("does nothing without keys", async () => {
    delete process.env.MS_INGEST_KEY;
    expect((await pingRealUser("+1", fetch)).sent).toBe(false);
  });
});
