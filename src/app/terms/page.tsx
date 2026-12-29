import React from "react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Use | Veyoph",
  description:
    "Platform terms of use for Veyoph multi-cloud GPU discovery, Private Compute Desk procurement, and Solana Mainnet compute escrow.",
  alternates: {
    canonical: "https://veyoph.fun/terms",
  },
};

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="border-b border-[#26382D] pb-6">
        <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#51B67C]">
          Platform Terms
        </div>
        <h1 className="mt-2 font-display text-3xl font-semibold text-[#E5E9E4]">
          Terms of Use
        </h1>
        <p className="mt-2 font-mono text-xs text-[#65736A]">
          Effective Date: December 29, 2026
        </p>
      </div>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-[#8F9D93]">
        <section>
          <h2 className="font-display text-lg font-semibold text-[#E5E9E4]">
            1. Nature of the Service
          </h2>
          <p className="mt-2">
            Veyoph is an independent software interface for discovering GPU
            computing offers, estimating rental costs, receiving hardware sizing
            guidance, and submitting private compute procurement requests.
            Veyoph does not own data centers, does not operate a physical
            hardware fleet, and is unaffiliated with Solana Foundation, Vast.ai,
            Runpod, Cudo Compute, Vultr, Akash Network, Lambda, Crusoe, or
            Scaleway.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg font-semibold text-[#E5E9E4]">
            2. Pricing Estimates &amp; External Execution
          </h2>
          <p className="mt-2">
            Market prices, availability indicators, and calculator outputs are
            informational estimates derived from third-party APIs at the
            displayed synchronization timestamp. Final rental execution, uptime
            SLAs, taxes, storage charges, and network egress billing occur
            under the terms of the selected GPU provider or non-custodial escrow
            lease.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg font-semibold text-[#E5E9E4]">
            3. Acceptable Use &amp; Prohibited Uploads
          </h2>
          <p className="mt-2">
            Users must not submit unlawful workloads, credentials, private keys,
            personal identity documents, or proprietary model weights into
            Private Compute Desk forms or AI Compute Broker prompts. Automated
            consumers must respect published API rate limits.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg font-semibold text-[#E5E9E4]">
            4. Software Infrastructure Utility
          </h2>
          <p className="mt-2">
            Veyoph provides non-custodial software infrastructure utility only
            and does not offer custody, brokerage, or investment solicitation.
          </p>
        </section>
      </div>
    </div>
  );
}
