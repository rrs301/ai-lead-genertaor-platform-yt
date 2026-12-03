import "server-only";

type DigestSettings = { emailEnabled: boolean; emailFrequency: string; digestTime: string; timezone: string };

function cloudConfig() {
  const { JOBS_API_URL, JOBS_API_KEY, APP_URL } = process.env;
  if (!JOBS_API_URL || !JOBS_API_KEY || !APP_URL) return null;
  try {
    const url = new URL(APP_URL);
    if (!/^https?:$/.test(url.protocol) || ["localhost", "127.0.0.1", "0.0.0.0", "::1"].includes(url.hostname)) return null;
  } catch { return null; }
  return { apiUrl: JOBS_API_URL.replace(/\/+$/, ""), apiKey: JOBS_API_KEY, appUrl: APP_URL.replace(/\/+$/, "") };
}

async function requestSchedule(method: "POST" | "PATCH" | "DELETE", scheduleId: string | null, body?: object) {
  const cloud = cloudConfig();
  if (!cloud) throw new Error("Automatic daily digests need CloudHike Jobs and a public APP_URL. Configure those values, or switch email delivery to Immediate.");
  const path = scheduleId ? `/schedules/${encodeURIComponent(scheduleId)}` : "/schedules";
  const response = await fetch(`${cloud.apiUrl}${path}`, {
    method,
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
    headers: { "content-type": "application/json", "x-api-key": cloud.apiKey },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (method === "DELETE" && response.status === 404) return null;
  if (!response.ok) throw new Error(`CloudHike could not update the digest schedule (${response.status}).`);
  if (method === "DELETE") return null;
  const payload = await response.json().catch(() => ({})) as { id?: string };
  const id = payload.id ?? scheduleId;
  if (!id) throw new Error("CloudHike returned no digest schedule id.");
  return id;
}

export async function syncDigestSchedule(
  userId: number,
  settings: DigestSettings,
  previousScheduleId: string | null,
) {
  const wantsDaily = settings.emailEnabled && settings.emailFrequency === "daily";
  const cloud = cloudConfig();
  if (!wantsDaily) {
    if (previousScheduleId && cloud) await requestSchedule("DELETE", previousScheduleId);
    return null;
  }
  // Development can save the preference and manually send a digest from Settings. Production
  // refuses a false promise: the user must have a real scheduler configured.
  if (!cloud && process.env.NODE_ENV === "production") throw new Error("Automatic daily digests need CloudHike Jobs and a public APP_URL. Configure those values, or switch email delivery to Immediate.");
  if (!cloud) return null;

  const [hour, minute] = settings.digestTime.split(":").map(Number);
  const body = {
    name: `Scout daily digest · user ${userId}`,
    cron: `${minute} ${hour} * * *`,
    timezone: settings.timezone,
    enabled: true,
    url: `${cloud.appUrl}/api/jobs/notification-digest`,
    method: "POST",
    body: { userId },
    callbackUrl: null,
  };
  return requestSchedule(previousScheduleId ? "PATCH" : "POST", previousScheduleId, body);
}

export function isResendConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
}

export function isDigestSchedulerConfigured() {
  return cloudConfig() !== null;
}
