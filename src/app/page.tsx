import React from "react";
import { HomeExperience } from "@/components/home/home-experience";
import { getMarketData } from "@/lib/providers/market-service";
import { getStakingSnapshot } from "@/lib/staking/service";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [market, stakingSnapshot] = await Promise.all([
    getMarketData({
      availability: "available_only",
      productCategory: "all_dedicated",
      sortBy: "price_per_gpu_asc",
      limit: 150,
    }),
    getStakingSnapshot(),
  ]);

  return <HomeExperience market={market} stakingSnapshot={stakingSnapshot} />;
}
