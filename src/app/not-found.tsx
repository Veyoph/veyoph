import Link from "next/link";
import { ArrowRight } from "lucide-react";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-28 sm:px-6 lg:px-8">
      <div className="plate-corners rounded-[2px] border border-[#26382D] bg-[#0C120E] p-8 sm:p-12">
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#51B67C]">
          404 · ROUTE NOT INDEXED
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold uppercase tracking-[-0.03em] text-[#E5E9E4] sm:text-4xl">
          Requested resource does not exist.
        </h1>
        <p className="mt-3 max-w-lg text-sm leading-relaxed text-[#8F9D93]">
          Verify the path or return to the normalized multi-cloud GPU terminal.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/market"
            className="inline-flex items-center gap-2 rounded-[2px] border border-[#16834B] bg-[#16834B] px-5 py-3 font-mono text-xs font-medium uppercase tracking-wider text-[#060907] transition-colors hover:bg-[#51B67C]"
          >
            Explore GPU Market
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/"
            className="inline-flex items-center rounded-[2px] border border-[#26382D] bg-[#060907] px-5 py-3 font-mono text-xs uppercase tracking-wider text-[#E5E9E4] transition-colors hover:border-[#51B67C]"
          >
            Return Home
          </Link>
        </div>
      </div>
    </div>
  );
}
