import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const migrationsDir = path.join(process.cwd(), "supabase", "migrations");
const fileName = "20261222020000_series_category_open_professional_fields.sql";
const sql = readFileSync(path.join(migrationsDir, fileName), "utf8");
// Executable SQL only: comments document the evidence (including the old
// narrow list) and must not be mistaken for live rules.
const executable = sql
  .split("\n")
  .filter((line) => !line.trim().startsWith("--"))
  .join("\n");

describe("20261222020000 series category open professional fields", () => {
  it("runs after the series-creation alignment migration", () => {
    const names = readdirSync(migrationsDir).sort();
    expect(names.indexOf(fileName)).toBeGreaterThan(
      names.indexOf("20261222010000_series_creation_schema_alignment.sql")
    );
  });

  it("drops only the narrow category enumeration that caused 23514", () => {
    expect(executable).toContain(
      "drop constraint if exists content_series_category_check"
    );
    // No replacement enumeration: categories stay free professional text.
    expect(executable).not.toMatch(/category\s+in\s*\(/i);
    for (const narrow of ["quran", "fiqh", "seerah"]) {
      expect(executable).not.toContain(narrow);
    }
  });

  it("keeps the 1..60 category length rule and the 'general' default", () => {
    expect(executable).toContain("content_series_category_length_check");
    expect(executable).toContain(
      "check (char_length(btrim(category)) between 1 and 60)"
    );
    expect(executable).toContain("alter column category set default 'general'");
    expect(executable).toContain("set category = 'general'");
  });

  it("normalises stored blank optional text to NULL", () => {
    expect(executable).toContain("set cover_url = null");
    expect(executable).toContain("set description = null");
  });

  it("does not touch live RLS policies or grants", () => {
    expect(executable).not.toMatch(/create policy/i);
    expect(executable).not.toMatch(/drop policy/i);
    expect(executable).not.toMatch(/\bgrant\b/i);
    expect(executable).not.toMatch(/\brevoke\b/i);
    expect(executable).toContain("notify pgrst, 'reload schema';");
  });
});
