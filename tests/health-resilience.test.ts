import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GET } from "../app/api/health/route";
// Same specifier the route uses — guarantees one shared module instance, so the
// breaker tripped here is the one the route's snapshot reports.
import { getBreaker, withResilience } from "@/lib/resilience";

describe("health endpoint resilience snapshot", () => {
  it("keeps the existing shape and reports this instance's breaker states", async () => {
    const key = "test:health-trip";
    getBreaker(key, { failureThreshold: 1, resetMs: 60_000 });
    await assert.rejects(
      withResilience(
        key,
        async () => {
          throw Object.assign(new Error("fetch failed"), { code: "ECONNRESET" });
        },
        { retries: 0 }
      )
    );

    const res = await GET();
    const body = await res.json();

    // Existing consumers (CI smoke, uptime workflow) depend on these.
    assert.ok(body.checks, "checks section preserved");
    assert.ok("database" in body.checks, "database check preserved");
    assert.ok("version" in body, "version field preserved");

    assert.ok(body.resilience, "resilience section present");
    assert.ok(body.resilience.breakers, "breaker map present");
    assert.equal(body.resilience.breakers[key].state, "open");
    assert.equal(body.resilience.breakers[key].consecutiveFailures, 1);
    assert.equal(typeof body.resilience.breakers[key].failures, "number");
  });
});
