import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  RESEND_COOLDOWN_SECONDS,
  VERIFICATION_CODE_LENGTH,
  isCompleteCode,
  isValidEmail,
  normalizeEmail,
  resendLabel,
  sanitizeCode,
} from "../lib/email-verification";

describe("Email normalization", () => {
  it("trims and lowercases so one address maps to one account", () => {
    assert.equal(normalizeEmail("  Ada@Example.COM "), "ada@example.com");
    assert.equal(normalizeEmail("ada@example.com"), "ada@example.com");
    assert.equal(normalizeEmail("   "), "");
  });

  it("validates against the normalized form, not the raw input", () => {
    assert.ok(isValidEmail("  ADA@Example.com "));
    assert.ok(isValidEmail("ada+tag@example.co.uk"));
    assert.ok(!isValidEmail(""));
    assert.ok(!isValidEmail("   "));
    assert.ok(!isValidEmail("ada@example"));
    assert.ok(!isValidEmail("ada at example.com"));
    assert.ok(!isValidEmail("ada@example .com"));
  });
});

describe("Verification code", () => {
  it("keeps only digits and caps at the code length", () => {
    assert.equal(sanitizeCode("123 456"), "123456");
    assert.equal(sanitizeCode("12-34-56"), "123456");
    assert.equal(sanitizeCode("a1b2c3"), "123");
    assert.equal(sanitizeCode("1234567890"), "123456");
    assert.equal(sanitizeCode(""), "");
  });

  it("accepts exactly one full digits-only code", () => {
    assert.ok(isCompleteCode("123456"));
    assert.ok(!isCompleteCode("12345"), "five digits must not submit");
    assert.ok(!isCompleteCode("1234567"), "seven digits must not submit");
    assert.ok(!isCompleteCode("12345a"), "letters must not submit");
    assert.ok(!isCompleteCode("      "), "blank must not submit");
    assert.ok(!isCompleteCode(""));
  });

  it("matches the box count the widget renders", () => {
    assert.equal(VERIFICATION_CODE_LENGTH, 6);
    assert.equal(sanitizeCode("9".repeat(12)).length, VERIFICATION_CODE_LENGTH);
  });
});

describe("Resend cooldown", () => {
  it("labels both the countdown and the ready state", () => {
    assert.equal(resendLabel(0), "Resend code");
    assert.equal(resendLabel(30), "Resend in 30s");
    assert.equal(resendLabel(1), "Resend in 1s");
  });

  it("starts at a cooldown long enough to pace requests", () => {
    assert.ok(RESEND_COOLDOWN_SECONDS >= 10);
    assert.equal(resendLabel(RESEND_COOLDOWN_SECONDS), `Resend in ${RESEND_COOLDOWN_SECONDS}s`);
  });
});
