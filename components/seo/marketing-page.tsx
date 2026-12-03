import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type MarketingSection = { title: string; body: string; bullets?: string[] };
export type MarketingPageData = {
  path: string;
  eyebrow: string;
  title: string;
  description: string;
  sections: MarketingSection[];
  faqs?: Array<{ q: string; a: string }>;
  cta?: { label: string; href: string };
};

export function MarketingPage({ page, related }: { page: MarketingPageData; related: Array<{ href: string; label: string }> }) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: page.title, path: page.path }])} />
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
