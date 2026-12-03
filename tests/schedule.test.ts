import { describe, expect, it } from "vitest";
import { isCollectTime, parisHour } from "../worker/lib/schedule";

describe("heure de collecte (8h à Paris)", () => {
  it("hiver : 07:00 UTC = 8h Paris", () => {
    expect(parisHour(new Date("2026-12-03T07:00:00Z"))).toBe(8);
    expect(isCollectTime(new Date("2026-12-03T07:00:00Z"))).toBe(true);
    expect(isCollectTime(new Date("2026-12-03T06:00:00Z"))).toBe(false);
  });
  it("été : 06:00 UTC = 8h Paris", () => {
    expect(parisHour(new Date("2026-07-03T06:00:00Z"))).toBe(8);
    expect(isCollectTime(new Date("2026-07-03T06:00:00Z"))).toBe(true);
    expect(isCollectTime(new Date("2026-07-03T07:00:00Z"))).toBe(false);
  });
  it("jour de changement d'heure (29 mars 2026, passage à l'heure d'été)", () => {
    expect(isCollectTime(new Date("2026-03-29T06:00:00Z"))).toBe(true);
    expect(isCollectTime(new Date("2026-03-29T07:00:00Z"))).toBe(false);
  });
});
