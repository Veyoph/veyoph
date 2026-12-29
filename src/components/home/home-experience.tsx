"use client";

import React from "react";
import { LiteHomeView } from "@/components/home/lite-home-view";
import { ProHomeView } from "@/components/home/pro-home-view";
import { useUiMode } from "@/components/providers/ui-mode-provider";
import type { MarketDataset } from "@/lib/providers/market-service";
import type { StakingSnapshotResponse } from "@/lib/staking/service";

export function HomeExperience({
  market,
  stakingSnapshot,
}: {
  market: MarketDataset;
  stakingSnapshot: StakingSnapshotResponse;
}) {
  const { isLite } = useUiMode();

  if (isLite) {
    return <LiteHomeView market={market} stakingSnapshot={stakingSnapshot} />;
  }

  return <ProHomeView market={market} />;
}
