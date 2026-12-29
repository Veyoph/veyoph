"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity } from "lucide-react";
import type {
  PriceHistoryInterval,
  PriceHistoryPoint,
  PriceHistoryWindow,
} from "@/lib/providers/types";

interface AgentHistoryApiResponse {
  object: "gpu_price_history";
  read_only: boolean;
  model: string;
  matched_models?: string[];
  window: PriceHistoryWindow;
  interval: PriceHistoryInterval;
  category: string;
  first_recorded_at: string | null;
  coverage_hours: number;
  points: PriceHistoryPoint[];
}

const WINDOW_DEFAULT_INTERVAL: Record<PriceHistoryWindow, PriceHistoryInterval> =
  {
    "24h": "15m",
    "7d": "1h",
    "30d": "1h",
  };

export function PriceHistoryPanel({
  selectedModel,
  availableModels,
  onSelectModel,
}: {
  selectedModel: string;
  availableModels: string[];
  onSelectModel: (model: string) => void;
}) {
  const [windowRange, setWindowRange] = useState<PriceHistoryWindow>("24h");
  const interval = WINDOW_DEFAULT_INTERVAL[windowRange];

  const { data, isLoading } = useQuery<AgentHistoryApiResponse>({
    queryKey: ["agent-model-history", selectedModel, windowRange, interval],
    queryFn: async () => {
      const params = new URLSearchParams({
        model: selectedModel,
        window: windowRange,
        interval,
      });
      const res = await fetch(`/api/v1/agent/models/history?${params.toString()}`);
      if (!res.ok) {
        throw new Error("History fetch failed");
      }
      return res.json();
    },
    enabled: Boolean(selectedModel),
  });

  const points = data?.points ?? [];
  const latestPoint = points.length > 0 ? points[points.length - 1] : null;
  const chartData = points.map((pt) => ({
    time: pt.t.slice(5, 16).replace("T", " "),
    minUsd: pt.min,
    medianUsd: pt.median,
    maxUsd: pt.max,
    offers: pt.offers,
    providers: pt.providers,
  }));

  return (
    <section
      aria-labelledby="history-heading"
      className="rounded-[2px] border border-[#26382D] bg-[#0C120E]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26382D] bg-[#101B14] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Activity className="h-4 w-4 text-[#51B67C]" />
          <h2
            id="history-heading"
            className="font-mono text-xs font-medium uppercase tracking-widest text-[#E5E9E4]"
          >
            Observed Price History
          </h2>
          {data?.first_recorded_at && (
            <span className="font-mono text-[11px] text-[#65736A]">
              recording since {data.first_recorded_at}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Price history time window"
            className="inline-flex rounded-[2px] border border-[#26382D] bg-[#060907] p-0.5 font-mono text-[11px]"
          >
            {(["24h", "7d", "30d"] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWindowRange(w)}
                className={`px-2 py-0.5 uppercase transition-colors ${
                  windowRange === w
                    ? "bg-[#146B45] text-[#E5E9E4]"
                    : "text-[#8F9D93] hover:text-[#E5E9E4]"
                }`}
              >
                {w}
              </button>
            ))}
          </div>

          <select
            aria-label="Select GPU model for observed price history"
            value={selectedModel}
            onChange={(e) => onSelectModel(e.target.value)}
            className="rounded-[2px] border border-[#26382D] bg-[#060907] px-2.5 py-1 font-mono text-xs text-[#E5E9E4]"
          >
            {availableModels.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="p-4 sm:p-5">
        {isLoading ? (
          <div className="py-8 text-center font-mono text-xs text-[#8F9D93]">
            Querying recorded 15-minute price history...
          </div>
        ) : points.length < 2 ? (
          <div className="rounded-[2px] border border-[#26382D] bg-[#060907] p-5">
            <div className="font-mono text-xs uppercase tracking-wider text-[#E5E9E4]">
              {points.length === 1
                ? `Recording Baseline Active for ${selectedModel}`
                : `Awaiting First Recorded Bucket for ${selectedModel}`}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#8F9D93]">
              Veyoph records genuine 15-minute UTC market buckets from live
              non-stale offers and never backfills or interpolates missing
              intervals.{" "}
              {data?.first_recorded_at
                ? `Recording since ${data.first_recorded_at} (${data.coverage_hours}h observed).`
                : "History begins with the next live synchronization bucket."}{" "}
              Min and median curves render automatically once two or more
              buckets are recorded.
            </p>
            {latestPoint && (
              <div className="mt-3 border-t border-[#26382D] pt-3 font-mono text-[11px] text-[#51B67C] tabular-nums">
                Latest bucket ({latestPoint.t}): min $
                {latestPoint.min.toFixed(4)}/GPU/hr · median $
                {latestPoint.median.toFixed(4)}/GPU/hr · max $
                {latestPoint.max.toFixed(4)}/GPU/hr ({latestPoint.offers}{" "}
                offers across {latestPoint.providers} provider(s))
              </div>
            )}
          </div>
        ) : (
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#8F9D93] tabular-nums">
              <div>
                <span className="text-[#51B67C]">
                  Min ${latestPoint?.min.toFixed(4)}
                </span>{" "}
                ·{" "}
                <span className="text-[#E5E9E4]">
                  Median ${latestPoint?.median.toFixed(4)}
                </span>{" "}
                · Max ${latestPoint?.max.toFixed(4)} /GPU/hr
              </div>
              <div className="text-[#65736A]">
                {points.length} buckets ({interval}) · {data?.coverage_hours ?? 0}h
                coverage
                {data?.first_recorded_at
                  ? ` · recording since ${data.first_recorded_at}`
                  : ""}
              </div>
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid stroke="#26382D" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="time"
                    stroke="#65736A"
                    tick={{ fontSize: 10, fill: "#8F9D93" }}
                  />
                  <YAxis
                    stroke="#65736A"
                    tick={{ fontSize: 10, fill: "#8F9D93" }}
                    tickFormatter={(v) => `$${Number(v).toFixed(2)}`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#060907",
                      border: "1px solid #26382D",
                      fontSize: "12px",
                      fontFamily: "var(--font-ibm-plex-mono)",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="minUsd"
                    name="Min $/GPU/hr"
                    stroke="#51B67C"
                    strokeWidth={2}
                    dot={{ r: 2, fill: "#51B67C" }}
                  />
                  <Line
                    type="monotone"
                    dataKey="medianUsd"
                    name="Median $/GPU/hr"
                    stroke="#16834B"
                    strokeWidth={1.5}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
