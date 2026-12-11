import { describe, expect, it } from "vitest";
import en from "./en";
import uk from "./uk";
import i18n, { LANGUAGE_STORAGE_KEY, setLanguage, toLanguage } from "./index";
import { pickLocalized } from "./localized";

type Tree = { readonly [k: string]: string | Tree };

function leaves(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out.set(key, v);
    else for (const [kk, vv] of leaves(v, key)) out.set(kk, vv);
  }
  return out;
}

const placeholders = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("translations", () => {
  const enLeaves = leaves(en);
  const ukLeaves = leaves(uk);

  it("en and uk have identical key sets", () => {
    expect([...ukLeaves.keys()].sort()).toEqual([...enLeaves.keys()].sort());
  });

  it("no translation is empty", () => {
    for (const [k, v] of [...enLeaves, ...ukLeaves]) expect(v.trim(), k).not.toBe("");
  });

  it("interpolation placeholders match between languages", () => {
    for (const [k, v] of enLeaves) expect(placeholders(ukLeaves.get(k) ?? ""), k).toEqual(placeholders(v));
  });
});

describe("language handling", () => {
  it("defaults to Ukrainian", () => {
    expect(i18n.language).toBe("uk");
    expect(i18n.t("nav.events")).toBe("Журнал подій");
  });

  it("setLanguage switches, persists and updates <html lang>", async () => {
    await setLanguage("en");
    expect(i18n.t("nav.events")).toBe("Events");
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("en");
    expect(document.documentElement.lang).toBe("en");
  });

  it("normalises regional and unknown codes", () => {
    expect(toLanguage("en-US")).toBe("en");
    expect(toLanguage("uk-UA")).toBe("uk");
    expect(toLanguage("de")).toBe("uk");
    expect(toLanguage(undefined)).toBe("uk");
  });

  it("pickLocalized selects the active variant with fallback", () => {
    expect(pickLocalized({ en: "School", uk: "Школа" }, "uk")).toBe("Школа");
    expect(pickLocalized({ en: "School", uk: "" }, "uk")).toBe("School");
    expect(pickLocalized(null, "en")).toBe("");
  });
});
