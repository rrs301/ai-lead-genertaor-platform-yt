import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { createPageMetadata } from "@/lib/seo/metadata";
import { getAllBlogPosts, getBlogPost } from "@/lib/seo/blog";
import { JsonLd } from "@/components/seo/json-ld";
import { blogPostingSchema, breadcrumbSchema } from "@/lib/seo/schema";

type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  return getAllBlogPosts().map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = getBlogPost(slug);
  if (!post) return {};
  return createPageMetadata({ title: post.title, description: post.description, path: `/blog/${post.slug}`, type: "article" });
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  const post = getBlogPost(slug);
  if (!post) notFound();

  return (
    <article className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Blog", path: "/blog" }, { name: post.title, path: `/blog/${post.slug}` }])} />
      <JsonLd data={blogPostingSchema({ title: post.title, description: post.description, path: `/blog/${post.slug}`, publishedAt: post.publishedAt, updatedAt: post.updatedAt, author: post.author })} />
      <p className="text-sm font-medium text-primary">{post.category}</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight">{post.title}</h1>
      <p className="mt-4 text-muted-foreground">{post.description}</p>
      <p className="mt-3 text-sm text-muted-foreground">By {post.author} · {post.publishedAt} · {post.readTime}</p>
      <div className="mt-10 space-y-8 leading-7 text-muted-foreground">
        <p>{post.intro}</p>
        {post.sections.map((section) => (
          <section key={section.heading}>
            <h2 className="text-2xl font-semibold tracking-tight text-foreground">{section.heading}</h2>
            {section.paragraphs.map((p) => <p key={p} className="mt-3">{p}</p>)}
            {section.bullets && <ul className="mt-4 list-disc space-y-2 pl-5">{section.bullets.map((b) => <li key={b}>{b}</li>)}</ul>}
          </section>
        ))}
      </div>
      <div className="mt-12 rounded-xl border bg-muted/30 p-6">
        <h2 className="text-lg font-semibold text-foreground">Use Flowmuse responsibly</h2>
        <p className="mt-2 text-sm text-muted-foreground">Flowmuse helps you find relevant public conversations and prepare drafts, but you should review every lead and message before contacting anyone.</p>
        <Link href="/sign-up" className="mt-4 inline-block text-primary underline-offset-4 hover:underline">Try Flowmuse</Link>
      </div>
    </article>
  );
}
