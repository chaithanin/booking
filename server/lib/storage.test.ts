import { afterEach, describe, expect, it } from "vitest";
import { isDataUri, objectPathFor, persistImages, publicUrl, storageEnabled } from "./storage";

const png1x1 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

describe("storage helpers", () => {
  afterEach(() => { delete process.env.GCS_BUCKET; });

  it("detects image data URIs only", () => {
    expect(isDataUri(png1x1)).toBe(true);
    expect(isDataUri("https://storage.googleapis.com/b/x.png")).toBe(false);
    expect(isDataUri("data:text/html;base64,PHNjcmlwdD4=")).toBe(false); // ไม่ใช่รูป
  });

  it("names objects by content hash so re-uploads are idempotent", () => {
    const bytes = Buffer.from("same-bytes");
    const a = objectPathFor("MARINA_MGB_927", "image/jpeg", bytes);
    expect(a).toMatch(/^room-details\/MARINA_MGB_927\/[0-9a-f]{20}\.jpg$/);
    expect(objectPathFor("MARINA_MGB_927", "image/jpeg", bytes)).toBe(a);
    expect(objectPathFor("MARINA_MGB_927", "image/png", Buffer.from("other"))).not.toBe(a);
    expect(objectPathFor("Project LOVEIT/A/../x", "image/webp", bytes)).not.toContain("..");
  });

  it("builds public URLs with encoded path segments", () => {
    expect(publicUrl("my-bucket", "room-details/a b/x.png")).toBe("https://storage.googleapis.com/my-bucket/room-details/a%20b/x.png");
  });

  it("passes images through untouched when GCS_BUCKET is not set", async () => {
    expect(storageEnabled()).toBe(false);
    const result = await persistImages("k", [png1x1, "/soon.jpg"]);
    expect(result).toEqual({ images: [png1x1, "/soon.jpg"], uploaded: 0 });
  });
});
