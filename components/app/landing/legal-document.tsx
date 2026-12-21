import type { ReactNode } from "react";

export function LegalDocument({
  title,
  updated = "December 15, 2026",
  children,
}: {
  title: string;
  updated?: string;
  children: ReactNode;
}) {
  return (
    <article className="mx-auto max-w-4xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
      <p className="text-xs font-medium uppercase tracking-[0.16em] text-primary">Flowmuse · Legal</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">{title}</h1>
      <p className="mt-4 text-sm text-muted-foreground">Last updated {updated}</p>
      <div className="legal-prose mt-10 space-y-8 text-[15px] leading-7 text-muted-foreground">
        {children}
        <section>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">Contact</h2>
          <p>For privacy requests, legal notices, or questions about this document, email <a href="mailto:support@flowmuse.app">support@flowmuse.app</a>. Please identify your account or workspace and the nature of your request. Do not email passwords, authentication codes, or payment card details.</p>
        </section>
      </div>
    </article>
  );
}

export function LegalSection({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return <section id={id} className="scroll-mt-24 space-y-3"><h2 className="text-xl font-semibold tracking-tight text-foreground">{title}</h2>{children}</section>;
}
