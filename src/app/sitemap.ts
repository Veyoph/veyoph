import type { MetadataRoute } from "next";
import { resolveLiveTokenConfig } from "@/lib/token";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://veyoph.fun";
  const now = new Date("2026-12-29T09:00:00.000Z");
  const liveToken = resolveLiveTokenConfig();

  const routes: MetadataRoute.Sitemap = [
    { url: `${base}/`, lastModified: now, changeFrequency: "hourly", priority: 1 },
    { url: `${base}/market`, lastModified: now, changeFrequency: "hourly", priority: 0.95 },
    { url: `${base}/size`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${base}/benchmarks`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${base}/templates`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${base}/desk`, lastModified: now, changeFrequency: "daily", priority: 0.85 },
    { url: `${base}/broker`, lastModified: now, changeFrequency: "daily", priority: 0.85 },
    { url: `${base}/suppliers`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${base}/verify`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/docs`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/roadmap`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: `${base}/changelog`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: `${base}/privacy`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
    { url: `${base}/terms`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
  ];

  if (liveToken.isLaunched && liveToken.ca) {
    routes.push(
      { url: `${base}/token`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
      { url: `${base}/utility`, lastModified: now, changeFrequency: "daily", priority: 0.85 },
      { url: `${base}/stake`, lastModified: now, changeFrequency: "hourly", priority: 0.85 },
      { url: `${base}/vote`, lastModified: now, changeFrequency: "hourly", priority: 0.85 }
    );
  }

  return routes;
}
