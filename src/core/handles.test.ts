import { describe, expect, it } from "vitest";
import { handleUrl } from "@/core/handles";

describe("handleUrl", () => {
  it("links each kind of handle", () => {
    expect(handleUrl("phone", "+39 333 123 4567")).toBe("tel:+393331234567");
    expect(handleUrl("whatsapp", "333 1234567")).toBe("https://wa.me/393331234567");
    expect(handleUrl("instagram", "@tudor.v")).toBe("https://instagram.com/tudor.v");
    expect(handleUrl("instagram", "https://www.instagram.com/tudor.v/?hl=en")).toBe("https://instagram.com/tudor.v");
    expect(handleUrl("linkedin", "https://www.linkedin.com/in/ettore")).toBe("https://www.linkedin.com/in/ettore");
    expect(handleUrl("linkedin", "ettore-m")).toBe("https://www.linkedin.com/in/ettore-m");
    expect(handleUrl("email", "a@b.com")).toBe("mailto:a@b.com");
    expect(handleUrl("telegram", "@vlad")).toBe("https://t.me/vlad");
    expect(handleUrl("other", "https://x.com/a")).toBe("https://x.com/a");
  });
  it("returns null when it can't link", () => {
    expect(handleUrl("email", "not-an-email")).toBeNull();
    expect(handleUrl("other", "some note")).toBeNull();
    expect(handleUrl("whatsapp", "abc")).toBeNull();
    expect(handleUrl("phone", "  ")).toBeNull();
  });
});
