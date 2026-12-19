import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

function flatten(value: unknown, prefix = ""): string[] {
  if (!value || typeof value !== "object") return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix ? `${prefix}.${key}` : key),
  );
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith(".test.ts") && !name.endsWith(".test.tsx")
      ? [path]
      : [];
  });
}

describe("i18n completeness", () => {
  it("has identical Arabic and English keys", () => {
    expect(flatten(ar).sort()).toEqual(flatten(en).sort());
  });

  it("defines every literal translation key used in source", () => {
    const defined = new Set(flatten(ar));
    const used = new Set<string>();
    for (const file of sourceFiles(join(process.cwd(), "src"))) {
      const text = readFileSync(file, "utf8");
      Array.from(text.matchAll(/\bt\("([A-Za-z0-9_.]+)"/g)).forEach((match) => used.add(match[1]));
    }
    // Dynamic social reaction kinds rendered via t(`social.${kind}`).
    for (const kind of ["like", "insightful", "support"]) used.add(`social.${kind}`);
    expect(Array.from(used).filter((key) => !defined.has(key)).sort()).toEqual([]);
  });
});
