import { describe, it, expect } from "vitest";
import { redactText, looksLikePII } from "@/lib/redact";
import { personId, telemetryPersonId, normalizeHandle, chatPublicId, hmacId } from "@/lib/hash";
import { createHmac } from "node:crypto";

describe("redaction", () => {
  it("removes phone numbers in common formats", () => {
    for (const p of ["+1 (415) 555-0100", "415.555.0100", "+14155550100", "4155550100", "+86 138 0013 8000"]) {
      const out = redactText(`call me at ${p} ok`);
      expect(out).toContain("[phone]");
      expect(looksLikePII(out)).toBe(false);
    }
  });
  it("removes emails, links, street addresses, @handles and known names", () => {
    const out = redactText("Kevin said email kev@example.com, see https://x.co/abc, meet at 14020 NE 84th St; @dana come", ["Kevin"]);
    expect(out).not.toMatch(/kev@|https:|14020|Kevin|dana/i);
    expect(out).toContain("[email]");
    expect(out).toContain("[link]");
    expect(out).toContain("[address]");
  });
  it("keeps plan content (times, dates, @Rally) intact", () => {
    const out = redactText("@Rally dinner Fri 7:30pm or 2026-12-18 19:00?");
    expect(out).toContain("@Rally");
    expect(out).toContain("7:30pm");
    expect(out).toContain("2026-12-18 19:00");
  });
  it("redacts Chinese text with phone numbers", () => {
    expect(redactText("我的电话 13800138000 周五见")).toBe("我的电话 [phone] 周五见");
  });
});

describe("hashing", () => {
  it("normalizes handles", () => {
    expect(normalizeHandle("+1 (415) 555-0100")).toBe("+14155550100");
    expect(normalizeHandle("Foo@Bar.com")).toBe("foo@bar.com");
  });
  it("produces u_<24 hex> HMAC-SHA256 ids, stable and secret-dependent", () => {
    const a = personId("+14155550100", "s1");
    expect(a).toMatch(/^u_[0-9a-f]{24}$/);
    expect(personId("+1 415 555 0100", "s1")).toBe(a);
    expect(personId("+14155550100", "s2")).not.toBe(a);
    expect(a).toBe("u_" + createHmac("sha256", "s1").update("+14155550100").digest("hex").slice(0, 24));
  });
  it("telemetry id follows the shipmas-starter formula", () => {
    const id = telemetryPersonId("+14155550100", { ingestKey: "k", projectId: "p1" });
    expect(id).toBe("u_" + createHmac("sha256", "k").update("p1:linq:+14155550100").digest("hex").slice(0, 24));
  });
  it("chat ids are hashed too", () => {
    expect(chatPublicId("8f392755-6865-4b18-880a-227f9d8b458f", "s")).toMatch(/^c_[0-9a-f]{12}$/);
  });
  it("refuses an empty key", () => {
    expect(() => hmacId("", "x")).toThrow();
  });
});
