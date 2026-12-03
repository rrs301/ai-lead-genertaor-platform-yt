export type BlogPost = {
  slug: string;
  title: string;
  description: string;
  publishedAt: string;
  updatedAt: string;
  author: string;
  readTime: string;
  category: string;
  intro: string;
  sections: Array<{ heading: string; paragraphs: string[]; bullets?: string[] }>;
};

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: "find-people-looking-for-your-product",
    title: "How to Find People Looking for Your Product in Public Conversations",
    description: "A practical guide to finding buyer-intent conversations in public forums and communities without relying on cold guesswork.",
    publishedAt: "2026-05-01",
    updatedAt: "2026-05-01",
    author: "Flowmuse Team",
    readTime: "7 min read",
    category: "Customer Acquisition",
    intro: "People often describe the problem your product solves before they ever search for your brand. Learning to spot those public conversations can help you find relevant prospects earlier and start more useful outreach.",
    sections: [
      {
        heading: "Look for problem language, not only product keywords",
        paragraphs: [
          "Potential customers rarely use your marketing copy. They describe symptoms: wasted time, broken workflows, confusing tools, or missing results.",
          "Build a list of phrases your ideal buyer would naturally say when they feel the pain your product addresses.",
        ],
        bullets: ["Complaints about current tools", "Requests for recommendations", "Questions about alternatives", "Descriptions of manual workarounds"],
      },
      {
        heading: "Prioritize recent conversations with clear intent",
        paragraphs: [
          "A relevant post from months ago may no longer represent an active need. Focus on recent discussions where the author is actively looking for help or evaluating options.",
          "Intent is stronger when the person explains their context, constraints, or desired outcome.",
        ],
      },
      {
        heading: "Qualify before you reach out",
        paragraphs: [
          "Not every mention is a good lead. Check whether the person matches your audience, has the problem you solve, and is in a context where your product fits.",
          "Flowmuse helps by attaching source evidence, intent and fit scores, and draft outreach you can review before sending.",
        ],
      },
    ],
  },
  {
    slug: "buyer-intent-signals",
    title: "Buyer Intent Signals: What Businesses Should Look For",
    description: "Learn the public signals that suggest someone may be actively looking for a solution like yours.",
    publishedAt: "2026-05-08",
    updatedAt: "2026-05-08",
    author: "Flowmuse Team",
    readTime: "6 min read",
    category: "Sales Research",
    intro: "Buyer intent is not just a click on an ad. In public communities, intent often appears as questions, complaints, comparisons, and requests for recommendations.",
    sections: [
      {
        heading: "High-intent signals",
        paragraphs: ["The strongest signals usually include a problem, a desired outcome, and timing."],
        bullets: ["\"What tool should I use for...\"", "\"Looking for an alternative to...\"", "\"How do I solve...\"", "\"We need a better way to...\""],
      },
      {
        heading: "Context matters",
        paragraphs: [
          "A keyword match alone is not enough. A developer asking about analytics implementation may not be the same as a founder looking to buy analytics software.",
          "Use role, company context, and problem detail to evaluate fit.",
        ],
      },
      {
        heading: "Use evidence in outreach",
        paragraphs: [
          "When you reach out, reference the specific public conversation and the problem the person described. Keep it helpful and avoid assumptions you cannot verify.",
        ],
      },
    ],
  },
  {
    slug: "reddit-lead-generation-guide",
    title: "Reddit Lead Generation: A Practical, Respectful Guide",
    description: "How to find relevant Reddit discussions, evaluate intent, and engage responsibly without spamming communities.",
    publishedAt: "2026-05-15",
    updatedAt: "2026-05-15",
    author: "Flowmuse Team",
    readTime: "8 min read",
    category: "Reddit Prospecting",
    intro: "Reddit can surface high-intent conversations because people ask for honest recommendations and describe real problems. The opportunity comes with responsibility: relevance and respect matter.",
    sections: [
      {
        heading: "Find the right conversations",
        paragraphs: [
          "Search for pain points, alternatives, and recommendation requests in relevant subreddits. Recent posts are usually more actionable than old threads.",
        ],
      },
      {
        heading: "Avoid spammy outreach",
        paragraphs: [
          "Do not copy-paste the same pitch across threads. Read the post carefully, answer the question, and only mention your product when it genuinely fits.",
        ],
        bullets: ["Follow subreddit rules", "Disclose affiliation when appropriate", "Be useful before promotional", "Never automate posting without review"],
      },
      {
        heading: "Track evidence and next steps",
        paragraphs: [
          "Save the source link, why the post matched, and what follow-up makes sense. Flowmuse keeps the original conversation attached to each lead so your team can review context before responding.",
        ],
      },
    ],
  },
];

export function getAllBlogPosts() {
  return [...BLOG_POSTS].sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1));
}

export function getBlogPost(slug: string) {
  return BLOG_POSTS.find((post) => post.slug === slug);
}
