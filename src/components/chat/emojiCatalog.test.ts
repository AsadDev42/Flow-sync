import { describe, expect, it } from "vitest";
import { emojiReactionLabel, loadEmojiCatalog, loadEmojiVariants, searchEmoji } from "./emojiCatalog";

describe("bundled emoji reactions", () => {
  it("makes the full base catalog browsable and ranks an exact name ahead of aliases", async () => {
    const rows = await loadEmojiCatalog();
    expect(rows.length).toBeGreaterThan(1900);
    expect(searchEmoji(rows, "rocket")[0].emoji).toBe("🚀");
    expect(searchEmoji(rows, "launch").some((row) => row.emoji === "🚀")).toBe(true);
    expect(searchEmoji(rows, "🚀")[0].label).toBe("Rocket");
    expect(searchEmoji(rows, "pakistan", 9)[0].emoji).toBe("🇵🇰");
    expect(searchEmoji(rows, "rocket", 9)).toEqual([]);
    expect(emojiReactionLabel("❤️")).toBe("Heart");
    expect(emojiReactionLabel("🚀")).toBe("Rocket");
  });

  it("includes persistable skin-tone sequences and stable labels for chip accessibility", async () => {
    const rows = await loadEmojiVariants();
    expect(rows.length).toBeGreaterThan(1800);
    expect(rows.every(({ emoji }) => [...emoji].length <= 16)).toBe(true);
    const result = searchEmoji(rows, "thumbs up medium skin tone");
    expect(result.some((row) => row.emoji === "👍🏽")).toBe(true);
    expect(emojiReactionLabel("👍🏽")).toBe("Thumbs up: medium skin tone");
  });
});
