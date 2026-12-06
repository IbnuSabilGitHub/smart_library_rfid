"use client"

import * as React from "react"
import { PulseIcon } from "@phosphor-icons/react"
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts"

import {
  formatTimeShortWita,
  formatTimeWita,
} from "@/components/dashboard/formatters"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { TelemetryPoint } from "@/lib/types"

type ScaleMode = "ADAPTIVE" | "THRESHOLD"

const chartConfig = {
  humidity: {
    label: "Kelembapan (%)",
    color: "var(--chart-1)",
  },
  temperature: {
    label: "Suhu (°C)",
    color: "var(--chart-2)",
  },
} satisfies ChartConfig

interface TelemetryChartProps {
  data: TelemetryPoint[]
  humidityThreshold: number
  tempThreshold: number
}

function computeAdaptiveDomains(
  data: TelemetryPoint[],
  humidityThreshold: number,
  tempThreshold: number,
  includeThresholds: boolean
): {
  humDomain: [number, number]
  tempDomain: [number, number]
  showHumRef: boolean
  showTempRef: boolean
} {
  let minH = Infinity
  let maxH = -Infinity
  let minT = Infinity
  let maxT = -Infinity

  for (const p of data) {
    if (p.humidity < minH) minH = p.humidity
    if (p.humidity > maxH) maxH = p.humidity
    if (p.temperature < minT) minT = p.temperature
    if (p.temperature > maxT) maxT = p.temperature
  }

  // Humidity: occupy the upper band of the chart so it stays visually separated from temperature
  const humSpan = Math.max(4, maxH - minH)
  let humMin = Math.floor(minH - Math.max(3, humSpan * 0.65))
  let humMax = Math.ceil(maxH + Math.max(1.5, humSpan * 0.25))

  if (includeThresholds) {
    humMin = Math.min(humMin, Math.floor(humidityThreshold - 4))
    humMax = Math.max(humMax, Math.ceil(humidityThreshold + 2))
  }

  humMin = Math.max(0, humMin)
  humMax = Math.min(100, humMax)
  if (humMax - humMin < 8) {
    humMin = Math.max(0, humMax - 8)
  }

  // Temperature: occupy the lower band of the chart so the two lines do not overlap
  const tempSpan = Math.max(2, maxT - minT)
  let tempMin = Math.floor(minT - Math.max(0.8, tempSpan * 0.25))
  let tempMax = Math.ceil(maxT + Math.max(2, tempSpan * 0.65))

  if (includeThresholds) {
    tempMin = Math.min(tempMin, Math.floor(tempThreshold - 3))
    tempMax = Math.max(tempMax, Math.ceil(tempThreshold + 1.5))
  }

  tempMin = Math.max(-10, tempMin)
  tempMax = Math.min(60, tempMax)
  if (tempMax - tempMin < 4) {
    tempMax = Math.min(60, tempMin + 4)
  }

  return {
    humDomain: [humMin, humMax],
    tempDomain: [tempMin, tempMax],
    showHumRef: humidityThreshold >= humMin && humidityThreshold <= humMax,
    showTempRef: tempThreshold >= tempMin && tempThreshold <= tempMax,
  }
}

function formatSpanSummary(data: TelemetryPoint[]): string {
  if (data.length < 2) {
    return `${data.length} pembacaan`
  }
  const startMs = Date.parse(data[0].recorded_at)
  const endMs = Date.parse(data[data.length - 1].recorded_at)
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return `${data.length} titik data`
  }
  const diffMin = Math.round((endMs - startMs) / 60_000)
  if (diffMin < 2) {
    const diffSec = Math.max(1, Math.round((endMs - startMs) / 1000))
    return `${data.length} titik (${diffSec} detik terakhir)`
  }
  if (diffMin < 60) {
    return `${data.length} titik (${diffMin} menit terakhir)`
  }
  const hours = (diffMin / 60).toFixed(1).replace(/\.0$/, "")
  return `${data.length} titik (${hours} jam terakhir)`
}

export function TelemetryChart({
  data,
  humidityThreshold,
  tempThreshold,
}: TelemetryChartProps) {
  const [scaleMode, setScaleMode] = React.useState<ScaleMode>("ADAPTIVE")

  if (data.length === 0) {
    return (
      <Empty className="min-h-72 border border-dashed lg:min-h-[348px]">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <PulseIcon />
          </EmptyMedia>
          <EmptyTitle>Belum ada data suhu dan kelembapan</EmptyTitle>
          <EmptyDescription>
            Grafik kondisi ruang buku akan muncul otomatis setelah alat pemindai
            mulai mengirim data.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  const startMs = Date.parse(data[0].recorded_at)
  const endMs = Date.parse(data[data.length - 1].recorded_at)
  const showSecondsOnAxis =
    Number.isFinite(startMs) &&
    Number.isFinite(endMs) &&
    endMs - startMs < 5 * 60_000

  const chartData = data.map((point) => ({
    ...point,
    label: showSecondsOnAxis
      ? formatTimeWita(point.recorded_at)
      : formatTimeShortWita(point.recorded_at),
  }))

  const { humDomain, tempDomain, showHumRef, showTempRef } =
    computeAdaptiveDomains(
      data,
      humidityThreshold,
      tempThreshold,
      scaleMode === "THRESHOLD"
    )

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {formatSpanSummary(data)}
          {scaleMode === "ADAPTIVE" && (!showHumRef || !showTempRef)
            ? ` (batas aman ${humidityThreshold.toFixed(0)}% / ${tempThreshold.toFixed(0)} °C)`
            : ""}
        </span>

        <ToggleGroup
          variant="outline"
          size="sm"
          spacing={0}
          value={[scaleMode]}
          onValueChange={(next) => {
            const picked = next[0] as ScaleMode | undefined
            if (picked) {
              setScaleMode(picked)
            }
          }}
        >
          <ToggleGroupItem value="ADAPTIVE">Fokus perubahan</ToggleGroupItem>
          <ToggleGroupItem value="THRESHOLD">Tampilkan batas</ToggleGroupItem>
        </ToggleGroup>
      </div>

      <ChartContainer
        config={chartConfig}
        className="aspect-auto h-72 w-full lg:h-[332px]"
      >
        <ComposedChart
          data={chartData}
          margin={{ top: 10, right: 8, left: 6, bottom: 0 }}
        >
          <defs>
            <linearGradient
              id="humidityAreaGradient"
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop
                offset="5%"
                stopColor="var(--color-humidity)"
                stopOpacity={0.28}
              />
              <stop
                offset="95%"
                stopColor="var(--color-humidity)"
                stopOpacity={0.02}
              />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            minTickGap={28}
          />
          <YAxis
            yAxisId="humidity"
            domain={humDomain}
            tickCount={5}
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tickFormatter={(val: number) => `${val}%`}
            width={46}
          />
          <YAxis
            yAxisId="temp"
            orientation="right"
            domain={tempDomain}
            tickCount={5}
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tickFormatter={(val: number) => `${val}°`}
            width={36}
          />
          {showHumRef ? (
            <ReferenceLine
              yAxisId="humidity"
              y={humidityThreshold}
              stroke="var(--chart-1)"
              strokeDasharray="4 4"
              strokeOpacity={0.85}
            />
          ) : null}
          {showTempRef ? (
            <ReferenceLine
              yAxisId="temp"
              y={tempThreshold}
              stroke="var(--chart-2)"
              strokeDasharray="4 4"
              strokeOpacity={0.85}
            />
          ) : null}
          <ChartTooltip
            content={
              <ChartTooltipContent
                indicator="line"
                labelFormatter={(_, payload) => {
                  const raw = payload?.[0]?.payload as
                    | { recorded_at?: string }
                    | undefined
                  if (!raw?.recorded_at) {
                    return ""
                  }
                  return `${formatTimeWita(raw.recorded_at)} WITA`
                }}
              />
            }
          />
          <Area
            yAxisId="humidity"
            type="monotone"
            dataKey="humidity"
            stroke="var(--color-humidity)"
            strokeWidth={2}
            fill="url(#humidityAreaGradient)"
            dot={{ r: 2, strokeWidth: 0, fill: "var(--color-humidity)" }}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
          <Line
            yAxisId="temp"
            type="monotone"
            dataKey="temperature"
            stroke="var(--color-temperature)"
            strokeWidth={2.2}
            dot={{ r: 2, strokeWidth: 0, fill: "var(--color-temperature)" }}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
          <ChartLegend content={<ChartLegendContent />} />
        </ComposedChart>
      </ChartContainer>
    </div>
  )
}
