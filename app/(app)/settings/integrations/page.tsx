import { redirect } from "next/navigation";

type SearchParams = Promise<{ connected?: string; error?: string }>;

export default async function LegacyIntegrationsRedirectPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const params = await searchParams;
  const query = new URLSearchParams();
  if (params.connected) query.set("connected", params.connected);
  if (params.error) query.set("error", params.error);
  const suffix = query.toString();
  redirect(`/apps${suffix ? `?${suffix}` : ""}`);
}
