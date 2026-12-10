import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { SSO_AUDIENCE, SSO_ISSUER, SSO_MAX_TTL_SEC, signTicket, ssoConfig, ssoRedirectUrl, verifyTicket } from "./ssoTicket";

const pair = () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return { priv: privateKey.export({ type: "pkcs8", format: "pem" }).toString(), pub: publicKey.export({ type: "spki", format: "pem" }).toString() };
};
const A = pair();
const B = pair();
const NOW = Date.parse("2026-12-10T10:00:00Z");
const sign = (o: Record<string, unknown> = {}) => signTicket({ sub: "agency_a", agencyCode: "AG-1" }, { privateKeyPem: A.priv, kid: "k1", now: NOW, ...o });

describe("ticket round trip", () => {
  it("verifies with the matching public key and carries only what Agency Care needs", () => {
    const { ticket, claims } = sign();
    const r = verifyTicket(ticket, A.pub, { now: NOW });
    expect(r).toEqual({ ok: true, claims });
    expect(Object.keys(claims).sort()).toEqual(["agc", "aud", "exp", "iat", "iss", "jti", "sub"]);
    expect(claims).toMatchObject({ iss: SSO_ISSUER, aud: SSO_AUDIENCE, sub: "agency_a", agc: "AG-1" });
  });

  it("is a standard compact JWS: ES256 header with the key id, 64-byte r||s signature", () => {
    const [h, , s] = sign().ticket.split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ alg: "ES256", typ: "JWT", kid: "k1" });
    expect(Buffer.from(s, "base64url")).toHaveLength(64);
  });

  it("every ticket has its own jti (a replay can be told apart)", () => {
    expect(sign().claims.jti).not.toBe(sign().claims.jti);
    expect(sign().claims.jti.length).toBeGreaterThanOrEqual(20);
  });

  it("lives 60 seconds by default and never more than the cap", () => {
    expect(sign().claims.exp - sign().claims.iat).toBe(60);
    expect(sign({ ttlSec: 10_000 }).claims.exp - sign().claims.iat).toBe(SSO_MAX_TTL_SEC);
    expect(sign({ ttlSec: 0 }).claims.exp - sign().claims.iat).toBe(1);
  });

  it("refuses to sign without a subject or an agency code", () => {
    expect(() => signTicket({ sub: "", agencyCode: "AG" }, { privateKeyPem: A.priv, kid: "k" })).toThrow();
    expect(() => signTicket({ sub: "u", agencyCode: "" }, { privateKeyPem: A.priv, kid: "k" })).toThrow();
  });
});

describe("verification refuses", () => {
  const { ticket } = sign();
  it("a different key", () => expect(verifyTicket(ticket, B.pub, { now: NOW })).toEqual({ ok: false, reason: "signature" }));
  it("a tampered payload", () => {
    const [h, p, s] = ticket.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, "base64url").toString()), agc: "AG-OTHER" })).toString("base64url");
    expect(verifyTicket(`${h}.${forged}.${s}`, A.pub, { now: NOW })).toEqual({ ok: false, reason: "signature" });
  });
  it("alg none and any algorithm but ES256", () => {
    const [, p] = ticket.split(".");
    for (const alg of ["none", "HS256", "RS256"]) {
      const h = Buffer.from(JSON.stringify({ alg, typ: "JWT" })).toString("base64url");
      expect(verifyTicket(`${h}.${p}.`, A.pub, { now: NOW }).ok).toBe(false);
      expect(verifyTicket(`${h}.${p}.AAAA`, A.pub, { now: NOW })).toEqual({ ok: false, reason: "alg" });
    }
  });
  it("an expired ticket, and one from the future", () => {
    expect(verifyTicket(ticket, A.pub, { now: NOW + 66_000 })).toEqual({ ok: false, reason: "expired" });
    expect(verifyTicket(ticket, A.pub, { now: NOW + 60_000 }).ok).toBe(true); // exactly at expiry, within skew
    expect(verifyTicket(ticket, A.pub, { now: NOW - 60_000 })).toEqual({ ok: false, reason: "not-yet-valid" });
  });
  it("the wrong issuer or audience", () => {
    expect(verifyTicket(sign({ issuer: "evil.example" }).ticket, A.pub, { now: NOW })).toEqual({ ok: false, reason: "issuer" });
    expect(verifyTicket(sign({ audience: "someone-else" }).ticket, A.pub, { now: NOW })).toEqual({ ok: false, reason: "audience" });
  });
  it("garbage", () => {
    for (const bad of ["", "a.b", "a.b.c.d", "...", undefined as unknown as string, "x.y.z"]) expect(verifyTicket(bad, A.pub, { now: NOW }).ok).toBe(false);
  });
  it("a signature of the wrong length", () => {
    const [h, p] = ticket.split(".");
    expect(verifyTicket(`${h}.${p}.${Buffer.alloc(70).toString("base64url")}`, A.pub, { now: NOW })).toEqual({ ok: false, reason: "signature" });
  });
});

describe("ssoConfig", () => {
  const key = "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----";
  it("is off unless both the key and the target are set", () => {
    expect(ssoConfig({})).toBeNull();
    expect(ssoConfig({ SSO_PRIVATE_KEY: key })).toBeNull();
    expect(ssoConfig({ AGENCY_CARE_SSO_URL: "https://ac.example/sso" })).toBeNull();
  });
  it("reads a PEM whose newlines were written as \\n", () => {
    const c = ssoConfig({ SSO_PRIVATE_KEY: key.replace(/\n/g, "\\n"), AGENCY_CARE_SSO_URL: "https://ac.example/sso" })!;
    expect(c.privateKeyPem).toBe(key);
    expect(c.kid).toBe("booking-1");
    expect(ssoConfig({ SSO_PRIVATE_KEY: key, AGENCY_CARE_SSO_URL: "https://ac.example/sso", SSO_KEY_ID: "k9" })!.kid).toBe("k9");
  });
  it("only sends a ticket over https (plain http only to localhost), with no credentials or fragment in the address", () => {
    const base = { SSO_PRIVATE_KEY: key };
    expect(ssoConfig({ ...base, AGENCY_CARE_SSO_URL: "http://ac.example/sso" })).toBeNull();
    expect(ssoConfig({ ...base, AGENCY_CARE_SSO_URL: "http://localhost:3000/sso" })).not.toBeNull();
    expect(ssoConfig({ ...base, AGENCY_CARE_SSO_URL: "https://u:p@ac.example/sso" })).toBeNull();
    expect(ssoConfig({ ...base, AGENCY_CARE_SSO_URL: "https://ac.example/sso#x" })).toBeNull();
    expect(ssoConfig({ ...base, AGENCY_CARE_SSO_URL: "not a url" })).toBeNull();
    expect(ssoConfig({ ...base, AGENCY_CARE_SSO_URL: "javascript:alert(1)" })).toBeNull();
  });
});

describe("ssoRedirectUrl", () => {
  it("puts the ticket in the fragment, never the query", () => {
    const u = ssoRedirectUrl("https://ac.example/agency-portal/sso", "T.T.T");
    expect(u).toBe("https://ac.example/agency-portal/sso#ticket=T.T.T");
    expect(new URL(u).search).toBe("");
  });
});
