import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/brain/route";

async function testMessage(text: string) {
  const r = await POST(new Request("https://example.com/api/brain", {
    method: "POST", body: JSON.stringify({ text, is_group: true }),
  }));
  expect(r.status).toBe(200);
  return r.json();
}

function model(response: Response) {
  vi.stubEnv("NEBIUS_API_KEY", "test-only");
  vi.stubEnv("NEBIUS_MODEL_ID", "test-model");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
}

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("tester decisions", () => {
  it("keeps small talk silent without contacting the model", async () => {
    model(new Response());
    expect(await testMessage("lol did you see that video")).toMatchObject({
      source: "policy", decision: { speak: false, llm_called: false },
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("explains missing configuration without inventing a confidence", async () => {
    vi.stubEnv("NEBIUS_API_KEY", "");
    const res = await testMessage("Rally 周六带娃去公园还是吃早茶？");
    expect(res).toMatchObject({ source: "fallback", decision: { speak: true, llm_called: false } });
    expect(res.decision.reason).toContain("not configured");
    expect(res.brain).not.toHaveProperty("confidence");
    expect(res.brain.lang).toBe("zh");
  });

  it("uses the final decision and preserves genuine model confidence", async () => {
    const content = JSON.stringify({ should_speak: true, confidence: 0.63, reason: "uncertain", action: "propose_options" });
    model(Response.json({ choices: [{ message: { content } }] }));
    expect(await testMessage("anyone free sat for brunch?")).toMatchObject({
      source: "nebius", brain: { confidence: 0.63, should_speak: true },
      decision: { speak: false, llm_called: true }, telemetry: { model: "test-model" },
    });
  });

  it("does not return upstream failure bodies to the tester", async () => {
    model(new Response("private provider detail", { status: 503 }));
    const res = await testMessage("@Rally dinner this Friday? 4 of us");
    expect(res.source).toBe("fallback");
    expect(JSON.stringify(res)).not.toContain("private provider detail");
    expect(res.brain).not.toHaveProperty("confidence");
  });
});
