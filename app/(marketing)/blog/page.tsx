import type { Metadata } from "next";
import Link from "next/link";
import { createPageMetadata } from "@/lib/seo/metadata";
import { getAllBlogPosts } from "@/lib/seo/blog";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbSchema } from "@/lib/seo/schema";

export const metadata: Metadata = createPageMetadata({
  title: "Blog",
  description: "Practical guides on customer discovery, buyer intent, Reddit prospecting, and responsible AI lead generation.",
  path: "/blog",
});

export default function BlogPage() {
  const posts = getAllBlogPosts();
  return (
    <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Blog", path: "/blog" }])} />
      <h1 className="text-4xl font-semibold tracking-tight">Blog</h1>
      <p className="mt-4 max-w-3xl text-lg leading-8 text-muted-foreground">Practical guides for finding buyer intent, researching prospects, and using public conversations responsibly.</p>
      <div className="mt-12 grid gap-6">
        {posts.map((post) => (
          <article key={post.slug} className="rounded-xl border bg-card p-6">
            <p className="text-xs font-medium uppercase tracking-wide text-primary">{post.category}</p>
            <h2 className="mt-2 text-2xl font-semibold"><Link href={`/blog/${post.slug}`} className="hover:underline">{post.title}</Link></h2>
            <p className="mt-3 text-muted-foreground">{post.description}</p>
            <p className="mt-4 text-sm text-muted-foreground">{post.publishedAt} · {post.readTime}</p>
          </article>
        ))}
      </div>
    </div>
  );
}
