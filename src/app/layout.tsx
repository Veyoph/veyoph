import type { Metadata } from "next";
import { IBM_Plex_Mono, Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { AppProviders } from "@/components/providers/app-providers";
import { FloatingBrokerWidget } from "@/components/broker/floating-broker-widget";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { resolveLiveTokenConfig } from "@/lib/token";
import { getServerUiMode } from "@/lib/ui-mode-server";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "https://veyoph.fun"
  ),
  title: "Veyoph | Private GPU Infrastructure on Solana",
  description:
    "Private 16-Cloud GPU Infrastructure on Solana Mainnet. Compare live GPUs across 16 global clouds, claim a 1-hour Free GPU Trial ($0.00), or deploy 1-click AI stacks with non-custodial USDC, SOL, or NVDAx settlement.",
  icons: {
    icon: "/brand/logo.svg",
    apple: "/brand/logo-square.png",
  },
  openGraph: {
    title: "Veyoph | Private GPU Infrastructure on Solana",
    description:
      "Private GPU Infrastructure for builders and autonomous AI agents. 16 clouds, 1h Free GPU Trial, 1-click AI stacks, and non-custodial Solana Mainnet escrow.",
    siteName: "Veyoph",
    type: "website",
    images: [
      {
        url: "/brand/og-card-v2.png",
        width: 1200,
        height: 630,
        alt: "Veyoph Private GPU Infrastructure on Solana",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    site: "@Veyoph",
    creator: "@Veyoph",
    title: "Veyoph | Private GPU Infrastructure on Solana",
    description:
      "Private GPU Infrastructure for builders and autonomous AI agents. 16 clouds, 1h Free GPU Trial, 1-click AI stacks, and non-custodial Solana Mainnet escrow.",
    images: ["/brand/og-card-v2.png"],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialUiMode = await getServerUiMode();
  const liveToken = resolveLiveTokenConfig();
  const inlineWindowToken = liveToken.isLaunched && liveToken.ca
    ? JSON.stringify({
        ca: liveToken.ca,
        ticker: liveToken.ticker,
        buyUrl: liveToken.buyUrl,
        explorerUrl: liveToken.explorerUrl,
      })
    : "";

  return (
    <html
      lang="en"
      data-ui-mode={initialUiMode}
      className={`${spaceGrotesk.variable} ${inter.variable} ${ibmPlexMono.variable}`}
    >
      <head>
        <link
          rel="alternate"
          type="application/atom+xml"
          title="Veyoph Release Changelog"
          href="https://veyoph.fun/feed.xml"
        />
        <link
          rel="service-desc"
          type="application/vnd.oai.openapi+json"
          title="Veyoph Read-Only Agent API OpenAPI 3.1"
          href="https://veyoph.fun/api/v1/openapi.json"
        />
        <link
          rel="describedby"
          type="text/plain"
          title="Veyoph Machine-Readable Overview"
          href="https://veyoph.fun/llms.txt"
        />
        {inlineWindowToken ? (
          <script
            dangerouslySetInnerHTML={{
              __html: `window.__TOKEN__ = ${inlineWindowToken};`,
            }}
          />
        ) : null}
      </head>
      <body className="flex min-h-screen flex-col bg-[#060907] text-[#E5E9E4] antialiased">
        <AppProviders initialUiMode={initialUiMode}>
          <Navbar />
          <main className="flex-1 overflow-x-clip">{children}</main>
          <Footer />
          <FloatingBrokerWidget />
        </AppProviders>
      </body>
    </html>
  );
}
