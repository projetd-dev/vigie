import { describe, expect, it } from "vitest";
import { eurosToCents, parseProductInput, parseSearchQuery } from "../worker/lib/validation";

describe("eurosToCents", () => {
  it("convertit euros et virgule décimale en centimes", () => {
    expect(eurosToCents("399,90")).toBe(39990);
    expect(eurosToCents(399.9)).toBe(39990);
    expect(eurosToCents("0.1")).toBe(10);
    expect(eurosToCents(19.99)).toBe(1999);
  });
  it("renvoie null si vide et NaN si invalide", () => {
    expect(eurosToCents("")).toBeNull();
    expect(eurosToCents(undefined)).toBeNull();
    expect(eurosToCents("abc")).toBeNaN();
    expect(eurosToCents(-5)).toBeNaN();
    expect(eurosToCents(0)).toBeNaN();
    expect(eurosToCents(1e9)).toBeNaN();
  });
});

describe("parseProductInput", () => {
  it("accepte un produit minimal et reprend le nom comme recherche", () => {
    expect(parseProductInput({ name: "  Pixel 10a " })).toEqual({
      ok: true,
      value: { name: "Pixel 10a", query: "Pixel 10a", targetPriceCents: null, externalId: null, capacityGb: null },
    });
  });
  it("convertit le prix cible", () => {
    const r = parseProductInput({ name: "RTX 5070", query: "rtx 5070 12go", targetPrice: "549,99" });
    expect(r).toEqual({ ok: true, value: { name: "RTX 5070", query: "rtx 5070 12go", targetPriceCents: 54999, externalId: null, capacityGb: null } });
  });
  it("rejette nom vide, trop long, prix invalide et corps invalide", () => {
    expect(parseProductInput({ name: " " }).ok).toBe(false);
    expect(parseProductInput({ name: "x".repeat(101) }).ok).toBe(false);
    expect(parseProductInput({ name: "ok", targetPrice: "gratuit" }).ok).toBe(false);
    expect(parseProductInput(null).ok).toBe(false);
    expect(parseProductInput("texte").ok).toBe(false);
  });
});

describe("externalId et recherche", () => {
  it("accepte un identifiant numérique, refuse le reste", () => {
    expect(parseProductInput({ name: "a", externalId: "6513511726591212766" }).ok).toBe(true);
    expect(parseProductInput({ name: "a", externalId: "abc; drop" }).ok).toBe(false);
  });
  it("valide la requête de recherche", () => {
    expect(parseSearchQuery("  pixel   10a ")).toEqual({ ok: true, value: "pixel 10a" });
    expect(parseSearchQuery("a").ok).toBe(false);
    expect(parseSearchQuery(null).ok).toBe(false);
    expect(parseSearchQuery("x".repeat(101)).ok).toBe(false);
  });
});

describe("capacité", () => {
  it("accepte un entier plausible ou rien", () => {
    expect(parseProductInput({ name: "a", capacityGb: 128 })).toMatchObject({ ok: true, value: { capacityGb: 128 } });
    expect(parseProductInput({ name: "a", capacityGb: null })).toMatchObject({ ok: true, value: { capacityGb: null } });
    expect(parseProductInput({ name: "a", capacityGb: "128" }).ok).toBe(false);
    expect(parseProductInput({ name: "a", capacityGb: 12.5 }).ok).toBe(false);
    expect(parseProductInput({ name: "a", capacityGb: 99999 }).ok).toBe(false);
  });
});
