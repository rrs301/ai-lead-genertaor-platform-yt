import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { cloudhikeConfig, isSynchronousRunAnswer, publicAppUrl, verifyCloudhikeSignature } from "../lib/jobs/config";

function sign(body: string, key: string, timestamp = Math.floor(Date.now() / 1000)) {
  const digest = createHmac("sha256", key).update(`${timestamp}.${body}`).digest("hex");
  return `t=${timestamp},v1=${digest}`;
}

describe("CloudHike jobs configuration and signatures", () => {
  it("accepts a fresh signature and rejects stale or changed bodies", () => {
    const body = JSON.stringify({ scheduleId: "7c4f1f1e-0000-4000-8000-000000000000" });
    process.env.JOBS_API_KEY = "jobs_test_key";

    assert.equal(verifyCloudhikeSignature(body, sign(body, "jobs_test_key")), true);
    assert.equal(verifyCloudhikeSignature(body, sign(body, "other_key")), false);
    assert.equal(verifyCloudhikeSignature(`${body}x`, sign(body, "jobs_test_key")), false);
    assert.equal(
      verifyCloudhikeSignature(body, sign(body, "jobs_test_key", Math.floor(Date.now() / 1000) - 600)),
      false
    );
    assert.equal(verifyCloudhikeSignature(body, null), false);
    assert.equal(verifyCloudhikeSignature(body, "t=abc,v1=nothex"), false);
  });

  it("turns automatic schedules on only with keys, a public URL and production", () => {
    const saved = {
      JOBS_API_URL: process.env.JOBS_API_URL,
      JOBS_API_KEY: process.env.JOBS_API_KEY,
      APP_URL: process.env.APP_URL,
      NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
      NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    };
    const restore = () => {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    };

    try {
      process.env.JOBS_API_URL = "https://jobs.example.test/";
      process.env.JOBS_API_KEY = "jobs_test_key";
      delete process.env.APP_URL;
      delete process.env.NEXT_PUBLIC_APP_URL;
      delete process.env.NEXT_PUBLIC_SITE_URL;

      assert.equal(publicAppUrl(), null);
      assert.equal(cloudhikeConfig(), null);

      // Localhost is never reachable from CloudHike.
      process.env.APP_URL = "http://localhost:3000";
      assert.equal(cloudhikeConfig(), null);

      // Any public fallback is enough, and trailing slashes are removed.
      delete process.env.APP_URL;
      process.env.NEXT_PUBLIC_SITE_URL = "https://flowmuse.example.com/";
      assert.deepEqual(cloudhikeConfig(), {
        apiUrl: "https://jobs.example.test",
        apiKey: "jobs_test_key",
        appUrl: "https://flowmuse.example.com",
      });

      delete process.env.NEXT_PUBLIC_SITE_URL;
      process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com";
      assert.equal(cloudhikeConfig()?.appUrl, "https://app.example.com");

      // Missing keys keep the local runner.
      delete process.env.JOBS_API_KEY;
      assert.equal(cloudhikeConfig(), null);
    } finally {
      restore();
    }
  });

  it("tells a run acknowledgement from a synchronous run answer", () => {
    // What /api/jobs/lead-agent answers now: the run was taken, not finished.
    assert.equal(isSynchronousRunAnswer({ accepted: true, runId: "7c4f1f1e-0000-4000-8000-000000000000" }), false);

    // What an older synchronous build answered, and what the webhook still repairs.
    assert.equal(isSynchronousRunAnswer({ leadsFound: 3, status: "succeeded", cost: { credits: 1 } }), true);
    assert.equal(isSynchronousRunAnswer({ leadsFound: 0, status: "failed", error: "boom" }), true);

    // Cron callbacks, stored error bodies and missing bodies prove nothing about a run.
    assert.equal(isSynchronousRunAnswer({ ok: true, scanned: 0, recovered: 0 }), false);
    assert.equal(isSynchronousRunAnswer("error code: 524"), false);
    assert.equal(isSynchronousRunAnswer(null), false);
    assert.equal(isSynchronousRunAnswer(undefined), false);
  });
});
