import { describe, expect, it } from "vitest";
import { formatDate, formatLocationDate, formatTime, isolateBidi } from "./format";

// Midday UTC keeps the calendar day stable in Egypt (UTC+2) and US zones
// used by CI for the assertions below.
const iso = "2026-12-18T12:00:00.000Z";

describe("formatDate", () => {
  it("spells out the Arabic month instead of a numeric date", () => {
    const out = formatDate("ar", iso);
    expect(out).toContain("ديسمبر");
    expect(out).toContain("٢٠٢٦");
    // The old bare-"ar" output was "18/12/2026"; never regress to slashes.
    expect(out).not.toContain("/");
  });

  it("formats English with a spelled-out month", () => {
    expect(formatDate("en", iso)).toBe("December 18, 2026");
  });

  it("returns empty string for invalid input instead of 'Invalid Date'", () => {
    expect(formatDate("ar", "not-a-date")).toBe("");
    expect(formatDate("en", "")).toBe("");
  });
});

describe("formatLocationDate (bidi)", () => {
  it("isolates a Latin place name and an Arabic date so they cannot reorder", () => {
    const out = formatLocationDate("ar", "Cairo", iso);
    // Logical order: place first, then date, each wrapped in FSI…PDI.
    expect(out).toBe(`${isolateBidi("Cairo")} · ${isolateBidi(formatDate("ar", iso))}`);
    expect(out.indexOf("Cairo")).toBeLessThan(out.indexOf("ديسمبر"));
    expect(out).not.toContain("/");
  });

  it("isolates an Arabic place name with an English date", () => {
    const out = formatLocationDate("en", "القاهرة", iso);
    expect(out).toBe(`${isolateBidi("القاهرة")} · ${isolateBidi("December 18, 2026")}`);
  });

  it("omits a missing location without leaving a dangling separator", () => {
    expect(formatLocationDate("ar", null, iso)).toBe(isolateBidi(formatDate("ar", iso)));
    expect(formatLocationDate("ar", "  ", iso)).not.toContain("·");
  });
});

describe("formatTime", () => {
  it("returns a bidi-isolated short time", () => {
    const out = formatTime("en", iso);
    expect(out.startsWith("⁦")).toBe(true);
    expect(out.endsWith("⁩")).toBe(true);
    expect(out).toMatch(/\d{1,2}:\d{2}/);
  });

  it("returns empty string for invalid input", () => {
    expect(formatTime("ar", "nope")).toBe("");
  });
});
