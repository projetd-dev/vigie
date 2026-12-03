import { describe, expect, it } from "vitest";
import { isAuthorized } from "../worker/lib/auth";

const req = (auth?: string) => new Request("https://x.test/api/products", { headers: auth ? { Authorization: auth } : {} });

describe("isAuthorized", () => {
  it("accepte le bon jeton", async () => {
    expect(await isAuthorized(req("Bearer secret"), "secret")).toBe(true);
  });
  it("refuse jeton absent, faux ou mal formé", async () => {
    expect(await isAuthorized(req(), "secret")).toBe(false);
    expect(await isAuthorized(req("Bearer autre"), "secret")).toBe(false);
    expect(await isAuthorized(req("secret"), "secret")).toBe(false);
    expect(await isAuthorized(req("Bearer "), "secret")).toBe(false);
  });
});
