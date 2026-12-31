/**
 * Read-only billing baseline for pricing decisions.
 *
 * Answers the six questions we need answered before changing top-up pack pricing:
 *   1. Top-up attach rate and repeat-purchase rate
 *   2. Top-up revenue and revenue per paying user
 *   3. Real COGS per credit by search mode (from measured run costs)
 *   4. Credit utilization by plan
 *   5. Free -> paid and trial -> paid conversion
 *   6. Legacy Pro margin leak sizing
 *
 * Reads DATABASE_URL from the environment. Writes nothing.
 *
 * Usage:
 *   node --env-file=.env.local scripts/billing-baseline.mjs [--days 30]
 */
import postgres from "postgres";

const daysArgIndex = process.argv.indexOf("--days");
const DAYS = daysArgIndex > -1 ? Number(process.argv[daysArgIndex + 1]) : 30;
if (!Number.isFinite(DAYS) || DAYS <= 0) {
  console.error("--days must be a positive number");
  process.exit(1);
}

const url = process.env.DATABASE_URL?.trim();
if (!url) {
  console.error("DATABASE_URL is not set. Run with --env-file=.env.local");
  process.exit(1);
}

const sql = postgres(url, { max: 1, onnotice: () => {} });
const since = new Date(Date.now() - DAYS * 86_400_000);

const usd = (cents) => `$${(Number(cents || 0) / 100).toFixed(2)}`;
const pct = (n, d) => (d > 0 ? `${((n / d) * 100).toFixed(1)}%` : "n/a");
const money = (micros) => `$${(Number(micros || 0) / 1_000_000).toFixed(4)}`;

function section(title) {
  console.log(`\n${"=".repeat(72)}\n${title}\n${"=".repeat(72)}`);
}

try {
  console.log(`Billing baseline — last ${DAYS} days (window starts ${since.toISOString()})`);

  // ---------------------------------------------------------------- 1. attach
  section("1. Top-up attach & repeat rate");

  const [totals] = await sql`
    SELECT
      count(*) FILTER (WHERE u.created_at < ${since})::int AS paid_base,
      (SELECT count(*) FROM topup_purchases)::int AS topups_all_time,
      (SELECT count(DISTINCT user_id) FROM topup_purchases)::int AS buyers_all_time,
      (SELECT count(*) FROM topup_purchases WHERE purchased_at >= ${since})::int AS topups_window,
      (SELECT count(DISTINCT user_id) FROM topup_purchases WHERE purchased_at >= ${since})::int AS buyers_window
    FROM users u
    WHERE u.plan <> 'free'
  `;
  console.log(`Paid accounts (created before window): ${totals.paid_base}`);
  console.log(
    `Attach rate, all time:              ${totals.buyers_all_time} buyers of ${totals.paid_base} paid accounts = ${pct(
      totals.buyers_all_time,
      totals.paid_base
    )}`
  );
  console.log(
    `Window purchases:                   ${totals.topups_window} packs bought by ${totals.buyers_window} distinct users`
  );

  const repeat = await sql`
    SELECT count(*)::int AS buyers, count(*) FILTER (WHERE n > 1)::int AS repeat_buyers
    FROM (
      SELECT user_id, count(*) AS n FROM topup_purchases GROUP BY user_id
    ) t
  `;
  console.log(
    `Repeat purchase rate:               ${repeat[0].repeat_buyers} of ${repeat[0].buyers} buyers = ${pct(
      repeat[0].repeat_buyers,
      repeat[0].buyers
    )}`
  );

  const cadence = await sql`
    SELECT date_trunc('week', purchased_at)::date AS week, count(*)::int AS packs
    FROM topup_purchases WHERE purchased_at >= ${since}
    GROUP BY 1 ORDER BY 1
  `;
  if (cadence.length) {
    console.log("\nPacks per week:");
    for (const row of cadence) console.log(`  ${row.week.toISOString().slice(0, 10)}  ${row.packs}`);
  } else {
    console.log("\nNo top-ups in this window.");
  }

  // -------------------------------------------------------------- 2. revenue
  section("2. Top-up revenue");

  const [rev] = await sql`
    SELECT
      count(*)::int AS packs,
      coalesce(sum(amount_cents), 0)::int AS revenue_cents,
      count(DISTINCT user_id)::int AS buyers
    FROM topup_purchases WHERE purchased_at >= ${since}
  `;
  console.log(
    `Window: ${rev.packs} packs, ${usd(rev.revenue_cents)} revenue, ${rev.buyers} buyers, ` +
      `avg ${usd(rev.packs ? rev.revenue_cents / rev.packs : 0)} per pack`
  );

  const [lifetime] = await sql`
    SELECT count(*)::int AS packs, coalesce(sum(amount_cents), 0)::int AS revenue_cents
    FROM topup_purchases
  `;
  console.log(`All time: ${lifetime.packs} packs, ${usd(lifetime.revenue_cents)}`);

  const [subs] = await sql`
    SELECT
      count(*)::int AS active_subs,
      coalesce(sum(price_cents), 0)::int AS mrr_cents
    FROM subscriptions
    WHERE status IN ('active', 'trialing', 'past_due', 'payment_failed', 'canceling')
      AND billing_interval = 'monthly'
  `;
  const topupShare = rev.revenue_cents + subs.mrr_cents > 0
    ? pct(rev.revenue_cents, rev.revenue_cents + subs.mrr_cents)
    : "n/a";
  console.log(
    `Monthly card MRR (active):          ${usd(subs.mrr_cents)} across ${subs.active_subs} subscriptions`
  );
  console.log(`Top-up share of (window top-up + MRR): ${topupShare}`);

  const mix = await sql`
    SELECT credits_granted, amount_cents, count(*)::int AS packs
    FROM topup_purchases WHERE purchased_at >= ${since}
    GROUP BY 1, 2 ORDER BY 1
  `;
  if (mix.length) {
    console.log("\nPack mix in window:");
    for (const row of mix) {
      console.log(
        `  ${row.credits_granted} credits @ ${usd(row.amount_cents)} = ${usd(
          row.amount_cents / row.credits_granted
        )}/credit — ${row.packs} packs`
      );
    }
  }

  // ------------------------------------------------------------------ 3. COGS
  section("3. Real COGS per credit (measured, from run_cost_records)");

  const cogs = await sql`
    SELECT
      search_mode,
      count(*)::int AS runs,
      coalesce(sum(credits_consumed), 0)::int AS credits,
      coalesce(sum(estimated_cost_micros), 0)::bigint AS cost_micros
    FROM run_cost_records
    WHERE created_at >= ${since} AND run_status = 'succeeded'
    GROUP BY search_mode ORDER BY search_mode
  `;
  let totalCostMicros = 0n;
  let totalCredits = 0;
  for (const row of cogs) {
    totalCostMicros += row.cost_micros;
    totalCredits += row.credits;
    console.log(
      `  ${row.search_mode.padEnd(6)} ${String(row.runs).padStart(5)} runs, ${String(row.credits).padStart(
        5
      )} credits, cost ${money(row.cost_micros)}, ` +
        `${row.credits ? money(row.cost_micros / row.credits) : "n/a"}/credit`
    );
  }
  console.log(
    `  blended: ${totalCredits} credits, ${money(totalCostMicros)} — ${
      totalCredits ? money(totalCostMicros / totalCredits) : "n/a"
    }/credit`
  );

  const [topupCogs] = await sql`
    SELECT count(*)::int AS packs, coalesce(sum(credits_granted), 0)::int AS credits,
           coalesce(sum(amount_cents), 0)::int AS revenue_cents
    FROM topup_purchases WHERE purchased_at >= ${since}
  `;
  if (topupCogs.credits > 0 && totalCredits > 0) {
    const cogsPerCredit = Number(totalCostMicros) / totalCredits;
    const revenuePerCredit = (topupCogs.revenue_cents * 10_000) / topupCogs.credits;
    const margin = ((revenuePerCredit - cogsPerCredit) / revenuePerCredit) * 100;
    console.log(
      `\n  Top-up margin at measured COGS: ${usd(revenuePerCredit * 100)}/credit revenue vs ` +
        `${money(cogsPerCredit)}/credit cost = ${margin.toFixed(1)}% gross margin`
    );
  }

  // ----------------------------------------------------------- 4. utilization
  section("4. Credit utilization by plan");

  const util = await sql`
    SELECT
      u.plan,
      count(*)::int AS accounts,
      coalesce(sum(cb.monthly_credits_limit), 0)::int AS allocated,
      coalesce(sum(greatest(cb.monthly_credits_limit - cb.monthly_credits_remaining, 0)), 0)::int AS used,
      coalesce(sum(cb.purchased_credits_remaining), 0)::int AS topup_credits_held
    FROM users u
    JOIN credit_balances cb ON cb.user_id = u.id
    GROUP BY u.plan ORDER BY allocated DESC
  `;
  for (const row of util) {
    console.log(
      `  ${String(row.plan).padEnd(8)} ${String(row.accounts).padStart(4)} accts  ` +
        `allocated ${String(row.allocated).padStart(6)}  used ${String(row.used).padStart(6)} = ` +
        `${pct(row.used, row.allocated).padStart(6)}  ` +
        `unspent top-up credits held: ${row.topup_credits_held}`
    );
  }

  const [expiry] = await sql`
    SELECT count(*)::int AS expiring, coalesce(sum(credits_remaining), 0)::int AS credits
    FROM topup_purchases
    WHERE status = 'active' AND credits_remaining > 0 AND expires_at < ${new Date(Date.now() + 90 * 86_400_000)}
  `;
  console.log(
    `\n  Top-up credits expiring within 90 days (breakage): ${expiry.credits} credits across ${expiry.expiring} packs`
  );

  // ---------------------------------------------------------- 5. conversions
  section("5. Free -> paid and trial -> paid conversion");

  const [conv] = await sql`
    SELECT
      count(*)::int AS signups,
      count(*) FILTER (WHERE plan <> 'free')::int AS converted,
      count(*) FILTER (WHERE plan = 'pro')::int AS legacy_pro
    FROM users WHERE created_at < ${since}
  `;
  console.log(
    `Accounts created before window: ${conv.signups}, now on a paid plan: ${conv.converted} = ${pct(
      conv.converted,
      conv.signups
    )}`
  );

  const [trials] = await sql`
    SELECT
      count(*)::int AS started,
      count(*) FILTER (WHERE status = 'converted')::int AS converted
    FROM trials
  `;
  console.log(
    `Trials: ${trials.started} started, ${trials.converted} converted = ${pct(
      trials.converted,
      trials.started
    )}`
  );

  const byPlan = await sql`
    SELECT plan, count(*)::int AS n FROM users GROUP BY plan ORDER BY n DESC
  `;
  console.log("\nPlan mix (all users):");
  for (const row of byPlan) console.log(`  ${String(row.plan).padEnd(8)} ${row.n}`);

  // ------------------------------------------------------------ 6. legacy Pro
  section("6. Legacy Pro margin leak");

  const [pro] = await sql`
    SELECT count(*)::int AS pro_users FROM users WHERE plan = 'pro'
  `;
  const [proRuns] = await sql`
    SELECT count(*)::int AS runs, coalesce(sum(estimated_cost_micros), 0)::bigint AS cost_micros,
           coalesce(sum(credits_consumed), 0)::int AS credits
    FROM run_cost_records
    WHERE plan_slug = 'pro' AND created_at >= ${since}
  `;
  console.log(`Legacy Pro accounts: ${pro.pro_users}`);
  console.log(
    `  Pro runs in window: ${proRuns.runs}, ${proRuns.credits} credits, cost ${money(proRuns.cost_micros)}`
  );
  if (pro.pro_users > 0 && proRuns.credits > 0) {
    // Legacy Pro list price ($29) against its 30 monthly credits.
    const proRevenuePerCredit = (2900 * 10_000) / 30;
    const proCostPerCredit = Number(proRuns.cost_micros) / proRuns.credits;
    console.log(
      `  Effective: ${money(proRevenuePerCredit)}/credit revenue vs ${money(
        proCostPerCredit
      )}/credit cost`
    );
  }

  section("Interpretation guide");
  console.log(`- Attach rate: how many paid accounts ever bought a pack (single-pack ceiling).`);
  console.log(`- Repeat rate: friction evidence — low means checkout is too expensive per purchase.`);
  console.log(`- COGS/credit: the number that must stay well below every pack's $/credit.`);
  console.log(`- Utilization: low means plans are over-allocated; high means under-priced.`);
  console.log(`- Top-up share: how much of the business the add-on already is.`);
} catch (err) {
  console.error("Baseline query failed:", err.message ?? err);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
