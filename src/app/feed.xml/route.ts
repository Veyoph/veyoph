import { getChangelogEntries } from "@/lib/changelog";

export const dynamic = "force-dynamic";

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function buildAtomFeed(): string {
  const entries = getChangelogEntries();
  const updated = entries[0]?.publishedAt ?? "2026-12-29T09:00:00.000Z";

  const entriesXml = entries
    .map((entry) => {
      const linkTags = entry.links
        .map(
          (lnk) =>
            `    <link rel="${lnk.rel ?? "related"}" href="${escapeXml(lnk.href)}" title="${escapeXml(lnk.label)}" />`
        )
        .join("\n");

      const highlightsHtml = entry.highlights
        .map((item) => `<li>${escapeXml(item)}</li>`)
        .join("");

      const refsHtml = entry.links
        .map(
          (lnk) =>
            `<a href="${escapeXml(lnk.href)}">${escapeXml(lnk.label)}</a>`
        )
        .join(" · ");

      const contentHtml = `<p>${escapeXml(entry.summary)}</p><ul>${highlightsHtml}</ul><p>References: ${refsHtml}</p>`;

      return [
        "  <entry>",
        `    <id>${escapeXml(entry.id)}</id>`,
        `    <title>${escapeXml(entry.title)}</title>`,
        `    <updated>${escapeXml(entry.publishedAt)}</updated>`,
        `    <published>${escapeXml(entry.publishedAt)}</published>`,
        `    <category term="${escapeXml(entry.category)}" />`,
        linkTags,
        `    <summary type="text">${escapeXml(entry.summary)}</summary>`,
        `    <content type="html">${escapeXml(contentHtml)}</content>`,
        "  </entry>",
      ].join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    "  <id>https://veyoph.fun/feed.xml</id>",
    "  <title>Veyoph Release Changelog</title>",
    "  <subtitle>Verified releases across the Veyoph Private Compute platform, Solana Anchor escrow program, OpenAPI v1, and MCP server.</subtitle>",
    `  <updated>${escapeXml(updated)}</updated>`,
    '  <link rel="self" type="application/atom+xml" href="https://veyoph.fun/feed.xml" />',
    '  <link rel="alternate" type="text/html" href="https://veyoph.fun/changelog" />',
    "  <author>",
    "    <name>Veyoph Engineering</name>",
    "    <uri>https://veyoph.fun</uri>",
    "  </author>",
    entriesXml,
    "</feed>",
    "",
  ].join("\n");
}

export async function GET() {
  const xml = buildAtomFeed();
  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/atom+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
    },
  });
}
