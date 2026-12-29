import React from "react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy | Veyoph",
  description:
    "Data minimization, Ed25519 Solana wallet pseudonymity, client-side AES-256-GCM sealing, and retention policies on Veyoph.",
  alternates: {
    canonical: "https://veyoph.fun/privacy",
  },
};

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="border-b border-[#26382D] pb-6">
        <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#51B67C]">
          Privacy &amp; Data Governance
        </div>
        <h1 className="mt-2 font-display text-3xl font-semibold text-[#E5E9E4]">
          Privacy Policy
        </h1>
        <p className="mt-2 font-mono text-xs text-[#65736A]">
          Effective Date: December 29, 2026
        </p>
      </div>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-[#8F9D93]">
        <section>
          <h2 className="font-display text-lg font-semibold text-[#E5E9E4]">
            1. Data Minimization Principle
          </h2>
          <p className="mt-2">
            Veyoph collects only the minimum technical data required to display
            normalized GPU market offers, verify Solana wallet sessions, and
            process private compute procurement requests. Browsing the GPU
            Market, running the Compute Calculator, and calling the read-only
            Agent API require no account or wallet connection.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg font-semibold text-[#E5E9E4]">
            2. Pseudonymous Wallet Authentication
          </h2>
          <p className="mt-2">
            Authenticated features use Ed25519 Sign-In With Solana (SIWS). When
            you sign in, Veyoph stores your Base58 Solana wallet address, a
            cryptographic hash of your session token, and your default privacy
            preferences. Wallet authentication is pseudonymous rather than
            anonymous; public blockchain transactions linked to your wallet
            remain visible on public ledgers.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg font-semibold text-[#E5E9E4]">
            3. Private Compute Desk &amp; Field Encryption
          </h2>
          <p className="mt-2">
            By default, maximum budget ceilings and confidential technical notes
            on Private Compute Desk requests are encrypted in your browser via
            WebCrypto AES-256-GCM before leaving the client, transmitting only a
            salted SHA-256 commitment and client-sealed ciphertext (keeping both
            Veyoph operators and external suppliers blind to your ceiling). If
            you explicitly opt into budget disclosure, values are encrypted at
            rest in PostgreSQL using server-side AES-256-GCM with HKDF-derived
            keys and record-scoped AAD.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg font-semibold text-[#E5E9E4]">
            4. AI Compute Broker &amp; Private Session Mode
          </h2>
          <p className="mt-2">
            When Private Session mode is enabled in the AI Compute Broker,
            Veyoph stores zero conversation content in its database, excludes
            raw prompts from application logs, and sends zero prompt telemetry
            to analytics. If an external OpenAI-compatible LLM endpoint is
            configured by the deployment operator, sanitized workload prompts
            (excluding wallet addresses) are processed by that external AI
            service under its own data retention policies.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg font-semibold text-[#E5E9E4]">
            5. Retention &amp; User Deletion Rights
          </h2>
          <p className="mt-2">
            Authentication nonces expire after 10 minutes. Session cookies
            expire after 24 hours or immediately upon sign-out. Submitted,
            cancelled, or closed compute requests can be permanently deleted by
            their owner from the User Dashboard at any time, and closed or
            cancelled requests automatically expire after 90 days.
          </p>
        </section>

        <section>
          <h2 className="font-display text-lg font-semibold text-[#E5E9E4]">
            6. External GPU Providers &amp; Confidential Computing Disclaimer
          </h2>
          <p className="mt-2">
            Proceeding to an external GPU provider (such as Vast.ai, Vultr, or
            Runpod) places your session under that provider&apos;s own terms,
            billing, and identity policies. Standard cloud GPU instances do not
            provide hardware-level confidential computing or Trusted Execution
            Environment (TEE) isolation against the physical host operator.
          </p>
        </section>
      </div>
    </div>
  );
}
