import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { UPSTREAM_ORIGIN, guardAuthRequest } from "../lib/auth-origin";

const DEPLOYMENT = "https://preview.example.com";
const AUTH_URL = `${DEPLOYMENT}/api/auth/sign-in/email`;

function post(headers: Record<string, string>, body = '{"email":"a@b.co"}') {
  return new Request(AUTH_URL, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });
}

async function expectRejected(result: Request | Response) {
  assert.ok(result instanceof Response, "cross-origin request must be rejected");
  assert.equal(result.status, 403);
  const payload = (await result.json()) as { code: string; message: string };
  assert.equal(payload.code, "INVALID_ORIGIN");
  assert.equal(payload.message, "Invalid origin");
}

describe("guardAuthRequest", () => {
  it("passes safe methods through untouched, whatever their origin", async () => {
    const request = new Request(`${DEPLOYMENT}/api/auth/get-session`, {
      headers: { Referer: "https://evil.example/attack" },
    });
    const result = await guardAuthRequest(request);
    assert.equal(result, request, "GET must reach the proxy unmodified");
  });

  it("rebuilds a same-origin POST under the origin Neon Auth trusts", async () => {
    const result = await guardAuthRequest(post({ Origin: DEPLOYMENT }));
    assert.ok(result instanceof Request, "same-origin request must be forwarded");
    assert.equal(result.headers.get("origin"), UPSTREAM_ORIGIN);
    assert.equal(result.method, "POST");
    assert.equal(result.url, AUTH_URL);
    assert.equal(result.headers.get("content-type"), "application/json");
    assert.equal(await result.text(), '{"email":"a@b.co"}');
  });

  it("rejects a cross-origin POST before it reaches Neon Auth", async () => {
    await expectRejected(await guardAuthRequest(post({ Origin: "https://evil.example" })));
  });

  it("rejects a cross-origin POST that carries only a referer", async () => {
    await expectRejected(
      await guardAuthRequest(post({ Referer: "https://evil.example/attack.html" })),
    );
  });

  it("rejects the opaque null origin from a sandboxed iframe", async () => {
    await expectRejected(await guardAuthRequest(post({ Origin: "null" })));
  });

  it("accepts a same-origin referer when no origin header is present", async () => {
    const result = await guardAuthRequest(post({ Referer: `${DEPLOYMENT}/sign-in` }));
    assert.ok(result instanceof Request);
    assert.equal(result.headers.get("origin"), UPSTREAM_ORIGIN);
  });

  it("accepts a non-browser client with no origin at all", async () => {
    const result = await guardAuthRequest(post({}));
    assert.ok(result instanceof Request);
    assert.equal(result.headers.get("origin"), UPSTREAM_ORIGIN);
    assert.equal(await result.text(), '{"email":"a@b.co"}');
  });
});
