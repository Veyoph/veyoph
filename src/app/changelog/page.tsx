import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, GitCommitHorizontal, Rss } from "lucide-react";
import { getChangelogEntries } from "@/lib/changelog";
import {
  VEYOPH_CONTRACTS_PUBLIC_URL,
  VEYOPH_GITHUB_REPO_URL,
} from "@/lib/repo-links";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Changelog | Veyoph",
  description:
    "Verified software releases across the Veyoph platform, Solana Anchor compute escrow, OpenAPI v1, and read-only MCP agent server.",
  alternates: {
    canonical: "https://veyoph.fun/changelog",
  },
};

export default function ChangelogPage() {
  const liveToken = resolveLiveTokenConfig();
  const entries = getChangelogEntries();

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="page-masthead border-b border-[#146B45] pb-10">
        <div className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.18em] text-[#51B67C]">
          <GitCommitHorizontal className="h-3.5 w-3.5" />
          Verified Release Ledger · Solana Mainnet
        </div>
        <h1 className="mt-2 font-display text-4xl font-semibold tracking-tight text-[#E5E9E4]">
          Changelog
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#8F9D93]">
          Public engineering log for the Veyoph Private Compute platform,
          Solana Anchor escrow program, read-only MCP agent server, and
          multi-cloud normalization engine. Every release links directly to its
          GitHub source, live endpoint, or Solscan program record.
        </p>

        <div className="mt-5 flex flex-wrap gap-3 font-mono text-xs">
          <a
            href="/feed.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#16834B] bg-[#0C442C] px-3.5 py-2 text-[#E5E9E4] hover:bg-[#16834B]"
          >
            <Rss className="h-3.5 w-3.5" />
            Atom Feed (/feed.xml)
          </a>
          <a
            href={VEYOPH_GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3.5 py-2 text-[#E5E9E4] hover:border-[#51B67C]"
          >
            Veyoph/veyoph (GitHub)
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
          <a
            href={VEYOPH_CONTRACTS_PUBLIC_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3.5 py-2 text-[#E5E9E4] hover:border-[#51B67C]"
          >
            Escrow Program (Solscan)
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
          {liveToken.isLaunched && liveToken.explorerUrl && (
            <a
              href={liveToken.explorerUrl}
              target="_blank"
              rel="noopener"
              className="inline-flex items-center gap-1.5 rounded-[2px] border border-[#26382D] bg-[#0C120E] px-3.5 py-2 text-[#8F9D93] hover:border-[#51B67C] hover:text-[#E5E9E4]"
            >
              {liveToken.ticker} Solscan
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>

      <div className="mt-10 space-y-6">
        {entries.map((entry) => (
          <article
            key={entry.id}
            className="rounded-[2px] border border-[#26382D] bg-[#0C120E] p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26382D] pb-3 font-mono text-xs">
              <div className="flex items-center gap-2.5">
                <span className="rounded-[2px] border border-[#16834B] bg-[#0C442C]/60 px-2 py-0.5 text-[11px] uppercase tracking-wider text-[#51B67C]">
                  {entry.category}
                </span>
                <span className="font-semibold text-[#E5E9E4]">
                  {entry.version}
                </span>
              </div>
              <time
                dateTime={entry.publishedAt}
                className="text-[11px] tracking-wider text-[#8F9D93]"
              >
                {entry.displayDate} · UTC
              </time>
            </div>

            <h2 className="mt-4 font-display text-xl font-semibold text-[#E5E9E4]">
              {entry.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#8F9D93]">
              {entry.summary}
            </p>

            <ul className="mt-4 space-y-1.5 text-xs leading-relaxed text-[#C7D1CA]">
              {entry.highlights.map((item) => (
                <li key={item} className="flex gap-2">
                  <span className="font-mono text-[#51B67C]">·</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="mt-5 flex flex-wrap gap-2.5 border-t border-[#26382D] pt-4 font-mono text-[11px]">
              {entry.links.map((lnk) => (
                <a
                  key={lnk.href}
                  href={lnk.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-[2px] border border-[#26382D] bg-[#060907] px-3 py-1.5 text-[#E5E9E4] transition-colors hover:border-[#51B67C] hover:text-[#51B67C]"
                >
                  {lnk.label}
                  <ArrowUpRight className="h-3 w-3" />
                </a>
              ))}
            </div>
          </article>
        ))}
      </div>

      <div className="mt-10 flex flex-wrap gap-3 border-t border-[#26382D] pt-6 font-mono text-xs">
        <Link
          href="/docs"
          className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-4 py-2 text-[#E5E9E4] hover:border-[#16834B]"
        >
          Developer Documentation
        </Link>
        {liveToken.isLaunched && (
          <Link
            href="/utility"
            className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-4 py-2 text-[#E5E9E4] hover:border-[#16834B]"
          >
            {liveToken.ticker} Utility &amp; Tiers
          </Link>
        )}
        <a
          href="/llms.txt"
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-4 py-2 text-[#8F9D93] hover:text-[#E5E9E4]"
        >
          llms.txt
        </a>
        <a
          href="/.well-known/security.txt"
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-[2px] border border-[#26382D] bg-[#0C120E] px-4 py-2 text-[#8F9D93] hover:text-[#E5E9E4]"
        >
          security.txt
        </a>
      </div>
    </div>
  );
}
