import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";

afterEach(() => vi.unstubAllEnvs());

describe("Rally companion page", () => {
  it("shows both expected decisions and keeps navigation on the page", () => {
    const html = renderToStaticMarkup(createElement(Home));
    expect(html).not.toContain('target="_blank"');
    expect(html).not.toMatch(/new tab/i);
    expect(html).toContain('href="#test"');
    expect(html).toContain("Compare both");
    expect(html).toContain("Rally headcount");
    expect(html).toContain("Vote, then RSVP");
    expect(html).toContain("IN +1");
    expect(html).toContain("IN +2");
    expect(html).toContain("@Rally dinner tomorrow at 6 or 7 PM?");
    expect(html).toContain("lol did you see that video");
    expect(html).toContain("Expected · <strong>Speak</strong>");
    expect(html).toContain("Expected · <strong>Stay quiet</strong>");
    expect(html).not.toContain("Model confidence");
  });

  it("offers the 40-second replay from the landing page and the judging section without autoplay", () => {
    const html = renderToStaticMarkup(createElement(Home));
    for (const area of [html.split("</nav>")[0], html.split('id="test"')[1].split('id="brain"')[0]]) {
      expect(area).toContain("Watch demo");
      expect(area).toContain("0:40");
      expect(area).toContain('aria-haspopup="dialog"');
      expect(area).toContain('src="/rally-in-sync.mp4"');
      expect(area).toContain('preload="none"');
      expect(area).toContain("playsInline");
      expect(area).toContain("controls");
      expect(area).not.toMatch(/autoplay/i);
      expect(area).toContain('href="https://youtu.be/LE142QBCYkI"');
    }
  });

  it("offers four example activities without requiring the WhatsApp bridge", () => {
    vi.stubEnv("LINQ_WHATSAPP_WEBHOOK_SECRET", "");
    const page = renderToStaticMarkup(createElement(Home));
    expect(page).toContain("Choose an example plan");
    for (const label of ["Hike", "Dinner", "Movies", "Road trip"]) {
      expect(page).toContain(`</svg>${label}</button>`);
    }
    expect(page).toContain("Hike at 10 AM");
    expect(page).not.toContain("WhatsApp");
  });

  it("offers the sharing instructions only for a configured bridge and identifies the sandbox limit", () => {
    for (const name of ["LINQ_API_KEY", "LINQ_WEBHOOK_SECRET", "LINQ_WHATSAPP_API_KEY", "PUBLIC_BASE_URL"]) {
      vi.stubEnv(name, "test-only");
    }
    vi.stubEnv("LINQ_WHATSAPP_WEBHOOK_SECRET", "");
    expect(renderToStaticMarkup(createElement(Home))).not.toContain("Rally share");
    vi.stubEnv("LINQ_WHATSAPP_WEBHOOK_SECRET", "test-only");
    const ready = renderToStaticMarkup(createElement(Home));
    expect(ready).toContain("Different chats.");
    expect(ready).toContain("One plan.");
    expect(ready).toContain("iMessage");
    expect(ready).toContain("WhatsApp");
    expect(ready).toContain("Rally share");
    expect(ready).toContain("linked sandbox phone");
    expect(ready).not.toContain("test-only");
  });
});
