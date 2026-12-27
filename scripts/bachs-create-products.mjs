/**
 * Creates the FlowMuse Bachs catalog: 6 recurring plan products and 3 one-time
 * credit top-up packs. Safe to run again: existing products are reused by
 * metadata.
 *
 * Usage:
 *   node --env-file=.env.local scripts/bachs-create-products.mjs --write-env
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Bachs } from "@bachs/sdk";

const apiKey = process.env.BACHS_API_KEY?.trim();
if (!apiKey) {
  console.error("BACHS_API_KEY is not set. Add it to .env.local first.");
  process.exit(1);
}

const catalog = [
  {
    env: "BACHS_STARTER_MONTHLY_PRODUCT_ID",
    name: "FlowMuse Starter (monthly)",
    description: "Starter plan, billed every month. 10 search credits each month.",
    amount: "29.00",
    cycle: { interval: "month", frequency: 1 },
    metadata: { app: "flowmuse", plan: "starter", cadence: "monthly" },
  },
  {
    env: "BACHS_STARTER_YEARLY_PRODUCT_ID",
    name: "FlowMuse Starter (yearly)",
    description: "Starter plan, billed every year. 10 search credits each month.",
    amount: "276.00",
    cycle: { interval: "year", frequency: 1 },
    metadata: { app: "flowmuse", plan: "starter", cadence: "yearly" },
  },
  {
    env: "BACHS_GROWTH_MONTHLY_PRODUCT_ID",
    name: "FlowMuse Growth (monthly)",
    description: "Growth plan, billed every month. 30 search credits each month.",
    amount: "79.00",
    cycle: { interval: "month", frequency: 1 },
    metadata: { app: "flowmuse", plan: "growth", cadence: "monthly" },
  },
  {
    env: "BACHS_GROWTH_YEARLY_PRODUCT_ID",
    name: "FlowMuse Growth (yearly)",
    description: "Growth plan, billed every year. 30 search credits each month.",
    amount: "756.00",
    cycle: { interval: "year", frequency: 1 },
    metadata: { app: "flowmuse", plan: "growth", cadence: "yearly" },
  },
  {
    env: "BACHS_AGENCY_MONTHLY_PRODUCT_ID",
    name: "FlowMuse Agency (monthly)",
    description: "Agency plan, billed every month. 75 search credits each month.",
    amount: "199.00",
    cycle: { interval: "month", frequency: 1 },
    metadata: { app: "flowmuse", plan: "agency", cadence: "monthly" },
  },
  {
    env: "BACHS_AGENCY_YEARLY_PRODUCT_ID",
    name: "FlowMuse Agency (yearly)",
    description: "Agency plan, billed every year. 75 search credits each month.",
    amount: "1908.00",
    cycle: { interval: "year", frequency: 1 },
    metadata: { app: "flowmuse", plan: "agency", cadence: "yearly" },
  },
  {
    env: "BACHS_TOPUP_5_PRODUCT_ID",
    name: "FlowMuse 5-credit top-up",
    description: "One-time purchase of 5 extra search credits. Valid for 12 months.",
    amount: "19.00",
    cycle: null,
    metadata: { app: "flowmuse", kind: "topup", pack: "boost", credits: "5" },
  },
  {
    env: "BACHS_TOPUP_15_PRODUCT_ID",
    name: "FlowMuse 15-credit top-up",
    description: "One-time purchase of 15 extra search credits. Valid for 12 months.",
    amount: "49.00",
    cycle: null,
    metadata: { app: "flowmuse", kind: "topup", pack: "sprint", credits: "15" },
  },
  {
    env: "BACHS_TOPUP_40_PRODUCT_ID",
    name: "FlowMuse 40-credit top-up",
    description: "One-time purchase of 40 extra search credits. Valid for 12 months.",
    amount: "119.00",
    cycle: null,
    metadata: { app: "flowmuse", kind: "topup", pack: "scale", credits: "40" },
  },
];

const bachs = new Bachs({ apiKey });

async function listAllProducts() {
  const items = [];
  let offset = 0;
  for (;;) {
    const page = await bachs.products.list({ limit: 100, offset });
    items.push(...(page.items ?? []));
    if (!page.pagination?.has_more) break;
    offset += page.pagination.limit ?? 100;
  }
  return items;
}

const existing = await listAllProducts();
const known = new Map();
for (const product of existing) {
  // Products created before packs were introduced carry `kind: "topup"` with
  // no `pack`; they are the Boost pack.
  const key =
    product.metadata?.app === "flowmuse"
      ? product.metadata?.kind === "topup"
        ? `topup:${product.metadata?.pack ?? "boost"}`
        : `${product.metadata.plan ?? "topup"}:${product.metadata.cadence ?? "once"}`
      : product.name;
  known.set(key, product);
}

const results = {};
for (const item of catalog) {
  const key =
    item.metadata.kind === "topup"
      ? `topup:${item.metadata.pack}`
      : `${item.metadata.plan}:${item.metadata.cadence}`;
  const found = known.get(key) ?? existing.find((p) => p.name === item.name);
  if (found) {
    results[item.env] = found.id;
    console.log(`reuse  ${item.name} -> ${found.id}`);
    continue;
  }
  const product = await bachs.products.create(
    {
      name: item.name,
      description: item.description,
      price: { currency: "USD", amount: item.amount },
      ...(item.cycle ? { billing_cycle: item.cycle } : {}),
      metadata: item.metadata,
    },
    { idempotencyKey: `flowmuse-product-${key.replace(":", "-")}-v1` }
  );
  results[item.env] = product.id;
  console.log(`create ${item.name} -> ${product.id}`);
}

console.log("\nENV");
for (const [name, id] of Object.entries(results)) console.log(`${name}=${id}`);

if (process.argv.includes("--write-env")) {
  const envPath = ".env.local";
  const lines = readFileSync(envPath, "utf8").split(/\r?\n/);
  const seen = new Set();
  const updated = lines.map((line) => {
    const match = /^([A-Z0-9_]+)=/.exec(line);
    if (match && results[match[1]]) {
      seen.add(match[1]);
      return `${match[1]}=${results[match[1]]}`;
    }
    return line;
  });
  for (const [name, id] of Object.entries(results)) {
    if (!seen.has(name)) updated.push(`${name}=${id}`);
  }
  writeFileSync(envPath, updated.join("\n"));
  console.log("\nWrote product IDs to .env.local");
}
