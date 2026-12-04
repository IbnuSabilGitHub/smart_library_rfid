"use client"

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

import { formatTimeShortWita } from "@/components/dashboard/formatters"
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
import type { TelemetryPoint } from "@/lib/types"

const chartConfig = {
  humidity: {
    label: "Kelembapan (% RH)",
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

export function TelemetryChart({
  data,
  humidityThreshold,
  tempThreshold,
}: TelemetryChartProps) {
  if (data.length === 0) {
    return (
      <Empty className="min-h-72 border border-dashed lg:min-h-[348px]">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <PulseIcon />
          </EmptyMedia>
          <EmptyTitle>Belum ada data sensor DHT11</EmptyTitle>
          <EmptyDescription>
            Grafik suhu dan kelembapan akan tampil otomatis setelah ESP32
            mengirim data ke endpoint telemetri.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  const chartData = data.map((point) => ({
    ...point,
    label: formatTimeShortWita(point.recorded_at),
  }))

  return (
    <ChartContainer
      config={chartConfig}
      className="aspect-auto h-72 w-full lg:h-[348px]"
    >
      <ComposedChart
        data={chartData}
        margin={{ top: 10, right: 8, left: 6, bottom: 0 }}
      >
        <defs>
          <linearGradient id="humidityAreaGradient" x1="0" y1="0" x2="0" y2="1">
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
          minTickGap={24}
        />
        <YAxis
          yAxisId="humidity"
          domain={[0, 100]}
          tickLine={false}
          axisLine={false}
          tickFormatter={(val: number) => `${val}%`}
          width={46}
        />
        <YAxis
          yAxisId="temp"
          orientation="right"
          domain={[15, 45]}
          tickLine={false}
          axisLine={false}
          tickFormatter={(val: number) => `${val}°`}
          width={36}
        />
        <ReferenceLine
          yAxisId="humidity"
          y={humidityThreshold}
          stroke="var(--chart-1)"
          strokeDasharray="4 4"
          strokeOpacity={0.75}
        />
        <ReferenceLine
          yAxisId="temp"
          y={tempThreshold}
          stroke="var(--chart-2)"
          strokeDasharray="4 4"
          strokeOpacity={0.75}
        />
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
                return `${formatTimeShortWita(raw.recorded_at)} WITA`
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
          isAnimationActive={false}
        />
        <Line
          yAxisId="temp"
          type="monotone"
          dataKey="temperature"
          stroke="var(--color-temperature)"
          strokeWidth={2.2}
          dot={false}
          isAnimationActive={false}
        />
        <ChartLegend content={<ChartLegendContent />} />
      </ComposedChart>
    </ChartContainer>
  )
}
