import fs from "node:fs";
import path from "node:path";
import { MemoryKV } from "./memory";

/**
 * In-memory KV mirrored to a JSON file. Good for `next dev` and a single long-lived server.
 * On Vercel the filesystem is per-instance and ephemeral (/tmp), so use the Upstash adapter there.
 */
export class FileKV extends MemoryKV {
  private timer: NodeJS.Timeout | null = null;
  constructor(private file: string) {
    super();
    try {
      const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, { v: string; exp?: number }>;
      for (const [k, e] of Object.entries(raw)) this.data.set(k, e);
    } catch {
      /* first run */
    }
  }
  protected changed(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      try {
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        fs.writeFileSync(this.file, JSON.stringify(Object.fromEntries(this.data)));
      } catch (err) {
        console.warn("[FileKV] write failed", (err as Error).message);
      }
    }, 50);
  }
}
