import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildCancelReason, CANCEL_REASON_DETAIL_MAX_LENGTH, CANCEL_REASON_MAX_LENGTH, CANCEL_REASONS } from "../lib/billing/cancellation-reason";

describe("Cancellation reason payload", () => {
  it("maps every known option to its human-readable label", () => {
    for (const option of CANCEL_REASONS) {
      assert.equal(buildCancelReason(option.value, ""), option.label);
    }
  });

  it("omits the field when nothing was chosen", () => {
    assert.equal(buildCancelReason("", ""), undefined);
    assert.equal(buildCancelReason("not-a-real-option", "some text"), undefined);
  });

  it("prefixes free text for the other option", () => {
    assert.equal(buildCancelReason("other", "We consolidated tools"), "Other: We consolidated tools");
    assert.equal(buildCancelReason("other", "   "), "Other");
    assert.equal(buildCancelReason("other", ""), "Other");
  });

  it("trims surrounding whitespace from free text", () => {
    assert.equal(buildCancelReason("other", "  moved to a competitor  "), "Other: moved to a competitor");
  });

  it("caps free text at the cancel route's 200-char limit", () => {
    const longDetail = "x".repeat(500);
    const reason = buildCancelReason("other", longDetail);
    assert.ok(reason);
    assert.equal(reason.length, CANCEL_REASON_MAX_LENGTH);
    assert.ok(reason.startsWith("Other: "));
  });

  it("accepts a full-length detail without truncating what the customer typed", () => {
    const detail = "y".repeat(CANCEL_REASON_DETAIL_MAX_LENGTH);
    assert.equal(
      buildCancelReason("other", detail),
      `Other: ${detail}`,
      "the input cap must leave room for the 'Other: ' prefix"
    );
    assert.equal(CANCEL_REASON_DETAIL_MAX_LENGTH, CANCEL_REASON_MAX_LENGTH - "Other: ".length);
    // Anything past the input cap is trimmed by the payload builder, never
    // allowed through to the route where it would fail body parsing.
    const overlong = buildCancelReason("other", detail + "zzz");
    assert.ok(overlong);
    assert.equal(overlong.length, CANCEL_REASON_MAX_LENGTH);
  });

  it("keeps the cap in sync with the /api/billing/cancel body schema", () => {
    // The route validates `reason` with zod `.max(200)`. An over-long value
    // fails body parsing and the route falls back to `immediate: false`, which
    // would silently downgrade an immediate cancellation to period end.
    assert.equal(CANCEL_REASON_MAX_LENGTH, 200);
  });

  it("offers unique, non-empty labels that all fit the limit", () => {
    const labels = CANCEL_REASONS.map((option) => option.label);
    assert.equal(new Set(labels).size, labels.length);
    assert.equal(new Set(CANCEL_REASONS.map((option) => option.value)).size, CANCEL_REASONS.length);
    for (const label of labels) {
      assert.ok(label.trim().length > 0);
      assert.ok(label.length <= CANCEL_REASON_MAX_LENGTH);
    }
    assert.ok(CANCEL_REASONS.some((option) => option.value === "other"));
  });
});
