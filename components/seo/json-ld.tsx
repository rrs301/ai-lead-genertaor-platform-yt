type JsonLdProps = { data: Record<string, unknown> | Array<Record<string, unknown>> };

/**
 * Renders schema.org structured data (JSON-LD).
 *
 * The tag is written as raw HTML instead of as a `<script>` element because
 * React only ever creates script elements on the client, where it warns:
 * "Encountered a script tag while rendering React component." JSON-LD is inert
 * data, so it does not need to execute — it only has to be present in the
 * server-rendered HTML for crawlers, which this keeps exactly the same.
 * `<` is escaped so a value can never close the tag early (XSS).
 */
export function JsonLd({ data }: JsonLdProps) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return (
    <div
      dangerouslySetInnerHTML={{
        __html: `<script type="application/ld+json">${json}</script>`,
      }}
    />
  );
}
