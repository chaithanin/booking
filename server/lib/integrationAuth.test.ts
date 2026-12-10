import { describe, expect, it } from "vitest";
import { DEFAULT_SCOPES, INTEGRATION_SCOPES, KEY_PREFIX, generateKey, hashKey, normalizeScopes } from "./integrationAuth";

describe("integration API keys", () => {
  it("generates bk_live_ keys with a stable hash and prefix", () => {
    const k = generateKey();
    expect(k.key.startsWith(KEY_PREFIX)).toBe(true);
    expect(k.key.length).toBeGreaterThan(40);
    expect(k.prefix).toBe(k.key.slice(0, KEY_PREFIX.length + 8));
    expect(k.keyHash).toBe(hashKey(k.key));
    expect(hashKey(` ${k.key} `)).toBe(k.keyHash);
    expect(generateKey().key).not.toBe(k.key);
  });
  it("keeps only known scopes", () => {
    expect(normalizeScopes(["read:units", "write:everything", "read:units"])).toEqual(["read:units"]);
    expect(normalizeScopes("read:units")).toEqual([]);
    expect(DEFAULT_SCOPES).not.toContain("read:units:pii");
  });
});

describe("read:agency-users", () => {
  it("is a scope a key can be given, and is never part of the default set", () => {
    expect(INTEGRATION_SCOPES.map((s) => s.id)).toContain("read:agency-users");
    expect(normalizeScopes(["read:agency-users"])).toEqual(["read:agency-users"]);
    expect(DEFAULT_SCOPES).not.toContain("read:agency-users");
  });
});
