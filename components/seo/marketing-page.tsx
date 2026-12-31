import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbSchema, faqSchema } from "@/lib/seo/schema";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type MarketingSection = { title: string; body: string; bullets?: string[] };
export type MarketingComparison = {
  title: string;
  note?: string;
  columns: string[];
  rows: Array<{ tool: string; cells: string[]; self?: boolean }>;
};
export type MarketingPageData = {
  path: string;
  eyebrow: string;
  title: string;
  description: string;
  sections: MarketingSection[];
  comparison?: MarketingComparison;
  faqs?: Array<{ q: string; a: string }>;
  cta?: { label: string; href: string };
};

export function MarketingPage({ page, related }: { page: MarketingPageData; related: Array<{ href: string; label: string }> }) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: page.title, path: page.path }])} />
      {page.faqs?.length ? (
        <JsonLd data={faqSchema(page.faqs.map(({ q, a }) => ({ question: q, answer: a })))} />
      ) : null}
      <p className="text-sm font-medium text-primary">{page.eyebrow}</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">{page.title}</h1>
      <p className="mt-5 max-w-3xl text-lg leading-8 text-muted-foreground">{page.description}</p>
      <div className="mt-8 flex gap-3">
        <Link href={page.cta?.href ?? "/sign-up"} className={cn(buttonVariants(), "gap-2")}>
          {page.cta?.label ?? "Start finding leads"} <ArrowRight className="size-4" />
        </Link>
        <Link href="/pricing" className={cn(buttonVariants({ variant: "outline" }))}>View pricing</Link>
      </div>

      <div className="mt-14 space-y-12">
        {page.sections.map((section) => (
          <section key={section.title} aria-labelledby={section.title.replace(/\s+/g, "-").toLowerCase()}>
            <h2 id={section.title.replace(/\s+/g, "-").toLowerCase()} className="text-2xl font-semibold tracking-tight">{section.title}</h2>
            <p className="mt-3 max-w-3xl leading-7 text-muted-foreground">{section.body}</p>
            {section.bullets && (
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {section.bullets.map((item) => (
                  <li key={item} className="rounded-lg border bg-card px-4 py-3 text-sm text-muted-foreground">{item}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      {page.comparison ? (
        <section className="mt-14" aria-labelledby="comparison">
          <h2 id="comparison" className="text-2xl font-semibold tracking-tight">{page.comparison.title}</h2>
          <div className="mt-5 hidden overflow-x-auto rounded-xl border bg-card md:block">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <caption className="sr-only">{page.comparison.title}</caption>
              <thead>
                <tr className="border-b bg-muted/40">
                  {page.comparison.columns.map((column) => (
                    <th key={column} scope="col" className="px-4 py-3 font-medium text-foreground">{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.comparison.rows.map((row) => (
                  <tr key={row.tool} className={cn("border-b last:border-0", row.self && "bg-primary/[0.04]")}>
                    <th scope="row" className="px-4 py-3 align-top font-medium text-foreground">
                      <span className="block">{row.tool}</span>
                      {row.self ? <span className="mt-1 block w-fit rounded-full border border-primary/30 px-2 py-0.5 text-[11px] font-normal text-primary">this site</span> : null}
                    </th>
                    {row.cells.map((cell, index) => (
                      <td key={`${row.tool}-${index}`} className="px-4 py-3 align-top text-muted-foreground">{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-5 grid gap-3 md:hidden">
            {page.comparison.rows.map((row) => (
              <article key={row.tool} className={cn("rounded-xl border bg-card p-4", row.self && "border-primary/40 bg-primary/[0.04]")}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-foreground">{row.tool}</h3>
                  {row.self ? <span className="rounded-full border border-primary/30 px-2 py-0.5 text-[11px] font-normal text-primary">this site</span> : null}
                </div>
                <dl className="mt-3 grid gap-2 text-sm">
                  {row.cells.map((cell, index) => (
                    <div key={`${row.tool}-${index}`} className="grid grid-cols-[minmax(0,6.5rem)_1fr] gap-3">
                      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{page.comparison?.columns[index + 1]}</dt>
                      <dd className="text-muted-foreground">{cell}</dd>
                    </div>
                  ))}
                </dl>
              </article>
            ))}
          </div>
          {page.comparison.note ? <p className="mt-3 text-xs leading-5 text-muted-foreground">{page.comparison.note}</p> : null}
        </section>
      ) : null}

      {page.faqs?.length ? (
        <section className="mt-14" aria-labelledby="faq">
          <h2 id="faq" className="text-2xl font-semibold tracking-tight">Frequently asked questions</h2>
          <dl className="mt-4 space-y-4">
            {page.faqs.map((faq) => (
              <div key={faq.q} className="rounded-lg border bg-card p-5">
                <dt className="font-medium">{faq.q}</dt>
                <dd className="mt-2 text-sm leading-6 text-muted-foreground">{faq.a}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      <aside className="mt-14 rounded-xl border bg-muted/30 p-6">
        <h2 className="text-lg font-semibold">Related pages</h2>
        <div className="mt-3 flex flex-wrap gap-3 text-sm">
          {related.map((item) => (
            <Link key={item.href} href={item.href} className="text-primary underline-offset-4 hover:underline">{item.label}</Link>
          ))}
        </div>
      </aside>
    </div>
  );
}
