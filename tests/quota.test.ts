import { describe, expect, it } from "vitest";
import { quotaExceeded } from "../worker/lib/quota";

describe("quotaExceeded", () => {
  it("autorise sous les limites", () => expect(quotaExceeded({ day: 9, month: 199 })).toBeNull());
  it("bloque à la limite quotidienne", () => expect(quotaExceeded({ day: 10, month: 12 })).toMatch(/quotidienne/));
  it("bloque à la limite mensuelle", () => expect(quotaExceeded({ day: 1, month: 200 })).toMatch(/mensuelle/));
});
