"use client"

import * as React from "react"
import { useTheme } from "next-themes"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowsLeftRightIcon,
  BankIcon,
  BellIcon,
  CarIcon,
  CaretDownIcon,
  CaretRightIcon,
  CheckIcon,
  CoffeeIcon,
  CopyIcon,
  CreditCardIcon,
  DotsThreeIcon,
  FilmSlateIcon,
  GearIcon,
  MagnifyingGlassIcon,
  MinusIcon,
  MoonIcon,
  PaletteIcon,
  PlusIcon,
  QuestionIcon,
  ShareNetworkIcon,
  ShieldCheckIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
  SpinnerGapIcon,
  SquaresFourIcon,
  SunIcon,
  TrashIcon,
  TrendUpIcon,
  UserIcon,
  WalletIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react"
import { Bar, BarChart, CartesianGrid, Cell, Label, Pie, PieChart, XAxis } from "recharts"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { AvatarGroup } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ui/button-group"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"

const COLOR_SWATCHES = [
  { label: "--background", style: { backgroundColor: "var(--background)" } },
  { label: "--foreground", style: { backgroundColor: "var(--foreground)" } },
  { label: "--primary", style: { backgroundColor: "var(--primary)" } },
  { label: "--secondary", style: { backgroundColor: "var(--secondary)" } },
  { label: "--muted", style: { backgroundColor: "var(--muted)" } },
  { label: "--accent", style: { backgroundColor: "var(--accent)" } },
  { label: "--border", style: { backgroundColor: "var(--border)" } },
  { label: "--chart-1", style: { backgroundColor: "var(--chart-1)" } },
  { label: "--chart-2", style: { backgroundColor: "var(--chart-2)" } },
  { label: "--chart-3", style: { backgroundColor: "var(--chart-3)" } },
  { label: "--chart-4", style: { backgroundColor: "var(--chart-4)" } },
  { label: "--chart-5", style: { backgroundColor: "var(--chart-5)" } },
] as const

const ICON_ITEMS = [
  { id: "copy", label: "Copy", Icon: CopyIcon },
  { id: "alert", label: "Warning", Icon: WarningCircleIcon },
  { id: "trash", label: "Delete", Icon: TrashIcon },
  { id: "share", label: "Share", Icon: ShareNetworkIcon },
  { id: "bag", label: "Bag", Icon: ShoppingBagIcon },
  { id: "more", label: "More", Icon: DotsThreeIcon },
  { id: "spin", label: "Loading", Icon: SpinnerGapIcon, spin: true },
  { id: "plus", label: "Add", Icon: PlusIcon },
  { id: "minus", label: "Remove", Icon: MinusIcon },
  { id: "left", label: "Previous", Icon: ArrowLeftIcon },
  { id: "right", label: "Next", Icon: ArrowRightIcon },
  { id: "check", label: "Confirm", Icon: CheckIcon },
  { id: "down", label: "Expand", Icon: CaretDownIcon },
  { id: "caret-right", label: "Navigate", Icon: CaretRightIcon },
  { id: "search", label: "Search", Icon: MagnifyingGlassIcon },
  { id: "gear", label: "Settings", Icon: GearIcon },
] as const

const TRAFFIC_DATA = [
  { month: "Jan", desktop: 186, mobile: 80 },
  { month: "Feb", desktop: 305, mobile: 200 },
  { month: "Mar", desktop: 237, mobile: 120 },
  { month: "Apr", desktop: 73, mobile: 190 },
  { month: "May", desktop: 209, mobile: 130 },
  { month: "Jun", desktop: 214, mobile: 140 },
]

const TRAFFIC_CONFIG = {
  desktop: {
    label: "Desktop",
    color: "var(--foreground)",
  },
  mobile: {
    label: "Mobile",
    color: "var(--muted-foreground)",
  },
} satisfies ChartConfig

const BROWSER_DATA = [
  { browser: "chrome", visitors: 375, fill: "var(--foreground)" },
  { browser: "edge", visitors: 220, fill: "var(--muted-foreground)" },
  { browser: "firefox", visitors: 190, fill: "var(--chart-3)" },
  { browser: "safari", visitors: 150, fill: "var(--border)" },
]

const BROWSER_CONFIG = {
  visitors: { label: "Visitors" },
  chrome: { label: "Chrome", color: "var(--foreground)" },
  edge: { label: "Edge", color: "var(--muted-foreground)" },
  firefox: { label: "Firefox", color: "var(--chart-3)" },
  safari: { label: "Safari", color: "var(--border)" },
} satisfies ChartConfig

const CURRENCY_ITEMS = [
  { value: "usd", label: "USD — United States Dollar" },
  { value: "idr", label: "IDR — Indonesian Rupiah" },
  { value: "eur", label: "EUR — Euro" },
  { value: "jpy", label: "JPY — Japanese Yen" },
]

const ENV_VARS = [
  { key: "DATABASE_URL", value: "••••••••••••••", secret: true },
  { key: "NEXT_PUBLIC_API", value: "https://api.example.com", secret: false },
  { key: "STRIPE_SECRET", value: "••••••••••••••", secret: true },
] as const

const TRANSACTIONS = [
  {
    id: "coffee",
    title: "Blue Bottle Coffee",
    category: "Food & Drink",
    date: "Today, 10:24 AM",
    amount: "-$6.50",
    positive: false,
    Icon: CoffeeIcon,
  },
  {
    id: "groceries",
    title: "Whole Foods Market",
    category: "Groceries",
    date: "Yesterday",
    amount: "-$142.30",
    positive: false,
    Icon: ShoppingCartIcon,
  },
  {
    id: "payout",
    title: "Stripe Payout",
    category: "Income",
    date: "Oct 12",
    amount: "+$4,200.00",
    positive: true,
    Icon: BankIcon,
  },
  {
    id: "uber",
    title: "Uber Technologies",
    category: "Transport",
    date: "Oct 11",
    amount: "-$24.10",
    positive: false,
    Icon: CarIcon,
  },
  {
    id: "netflix",
    title: "Netflix Subscription",
    category: "Entertainment",
    date: "Oct 10",
    amount: "-$19.99",
    positive: false,
    Icon: FilmSlateIcon,
  },
] as const

function StaticQrSvg() {
  const cells = [
    "1111111010101111111",
    "1000001001101000001",
    "1011101011001011101",
    "1011101000101011101",
    "1011101010101011101",
    "1000001011001000001",
    "1111111010101111111",
    "0000000011010000000",
    "1011011101101011010",
    "0101000110010100101",
    "1101101010111011011",
    "0000000011001010010",
    "1111111010110110101",
    "1000001001010001010",
    "1011101011101110111",
    "1011101000110010001",
    "1011101011010111101",
    "1000001010100010010",
    "1111111011011101111",
  ]
  return (
    <svg
      viewBox="0 0 19 19"
      className="size-36"
      shapeRendering="crispEdges"
      aria-label="Mobile pairing QR code"
    >
      <rect width="19" height="19" fill="#ffffff" />
      {cells.map((row, y) =>
        row.split("").map((bit, x) =>
          bit === "1" ? (
            <rect
              key={`${x}-${y}`}
              x={x}
              y={y}
              width={1}
              height={1}
              fill="#0a0a0a"
            />
          ) : null
        )
      )}
    </svg>
  )
}

export function ComponentShowcase() {
  const { resolvedTheme, setTheme } = useTheme()
  const mounted = React.useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  )

  const [twoFactorEnabled, setTwoFactorEnabled] = React.useState(false)
  const [sliderValue, setSliderValue] = React.useState<number[]>([35])
  const [switchEnabled, setSwitchEnabled] = React.useState(true)
  const [thresholdInput, setThresholdInput] = React.useState("75")
  const [currency, setCurrency] = React.useState<string>("usd")
  const [activeNav, setActiveNav] = React.useState("dashboard")
  const [activeAccountNav, setActiveAccountNav] = React.useState("billing")
  const [showSecrets, setShowSecrets] = React.useState(false)

  const totalVisitors = React.useMemo(
    () => BROWSER_DATA.reduce((sum, entry) => sum + entry.visitors, 0),
    []
  )

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Compact Top Header */}
      <header className="sticky top-0 z-20 border-b border-border/70 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">Preset b7PaZO816h</Badge>
            <span className="font-heading text-sm font-semibold">
              shadcn/ui Component Showcase
            </span>
            <span className="hidden text-xs text-muted-foreground sm:inline">
              base-vega · Source Sans 3 &amp; IBM Plex Sans · Phosphor
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setTheme(resolvedTheme === "dark" ? "light" : "dark")
            }
          >
            {mounted && resolvedTheme === "dark" ? (
              <SunIcon data-icon="inline-start" />
            ) : (
              <MoonIcon data-icon="inline-start" />
            )}
            <span>
              {mounted
                ? resolvedTheme === "dark"
                  ? "Light"
                  : "Dark"
                : "Theme"}
            </span>
          </Button>
        </div>
      </header>

      {/* 4-Column Bento Component Grid */}
      <main className="mx-auto grid max-w-7xl grid-cols-1 items-start gap-4 px-4 py-6 sm:px-6 md:grid-cols-2 xl:grid-cols-4">
        {/* COLUMN 1 */}
        <div className="flex flex-col gap-4">
          {/* Theme Tokens & Swatches */}
          <Card>
            <CardHeader>
              <CardTitle>Vega - Source Sans 3</CardTitle>
              <CardDescription>
                Designers love packing quirky glyphs into test phrases. This is
                a preview of the typography...
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-6 gap-2">
                {COLOR_SWATCHES.map((swatch) => (
                  <div key={swatch.label} className="flex flex-col gap-1">
                    <div
                      className="h-9 w-full rounded-lg border border-border/70"
                      style={swatch.style}
                    />
                    <span className="truncate font-mono text-[10px] text-muted-foreground">
                      {swatch.label}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Typography Hierarchy */}
          <Card>
            <CardHeader>
              <CardDescription className="text-[11px] font-medium tracking-wider uppercase">
                SOURCE SANS 3 - IBM PLEX SANS
              </CardDescription>
              <CardTitle className="font-heading text-xl leading-snug">
                Designing with rhythm and hierarchy.
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm leading-relaxed text-muted-foreground">
              <p>
                A strong body style keeps long-form content readable and
                balances the visual weight of headings.
              </p>
              <p>
                Thoughtful spacing and cadence help paragraphs scan quickly
                without feeling dense.
              </p>
            </CardContent>
            <CardFooter>
              <Button variant="outline" className="w-full">
                Share Feedback
              </Button>
            </CardFooter>
          </Card>

          {/* Codespaces / Local Tabs */}
          <Card>
            <CardContent className="pt-1">
              <Tabs defaultValue="codespaces" className="w-full">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="codespaces">Codespaces</TabsTrigger>
                  <TabsTrigger value="local">Local</TabsTrigger>
                </TabsList>
                <TabsContent value="codespaces" className="pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-sm font-medium">Codespaces</span>
                      <span className="text-xs text-muted-foreground">
                        Your workspaces in the cloud
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="icon-sm" aria-label="Add">
                        <PlusIcon />
                      </Button>
                      <Button variant="ghost" size="icon-sm" aria-label="More">
                        <DotsThreeIcon />
                      </Button>
                    </div>
                  </div>
                </TabsContent>
                <TabsContent value="local" className="pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-sm font-medium">Local Dev</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        ~/Coding/IoT/smart-library-rfid
                      </span>
                    </div>
                    <Badge variant="secondary">Active</Badge>
                  </div>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>

          {/* Empty State Card */}
          <Card>
            <CardContent className="p-2">
              <Empty className="p-6">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <PlusIcon />
                  </EmptyMedia>
                  <EmptyTitle className="text-base">
                    Distribute Track
                  </EmptyTitle>
                  <EmptyDescription>
                    Upload your first master to start reaching listeners on
                    Spotify, Apple Music, and more.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button size="sm">Create Release</Button>
                </EmptyContent>
              </Empty>
            </CardContent>
          </Card>

          {/* QR Scan Card */}
          <Card>
            <CardContent className="flex flex-col items-center gap-4 pt-2 text-center">
              <div className="rounded-xl bg-white p-3 shadow-xs">
                <StaticQrSvg />
              </div>
              <div className="flex flex-col gap-1">
                <p className="text-sm font-medium">
                  Scan to connect your mobile device
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Open the Ledger mobile app and scan this code to link your
                  device.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* COLUMN 2 */}
        <div className="flex flex-col gap-4">
          {/* Icon Grid Showcase */}
          <Card>
            <CardContent className="pt-1">
              <div className="grid grid-cols-8 gap-2">
                {ICON_ITEMS.map(({ id, label, Icon, ...rest }) => (
                  <button
                    key={id}
                    type="button"
                    title={label}
                    aria-label={label}
                    className="flex aspect-square items-center justify-center rounded-md border border-border/70 bg-muted/30 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <Icon
                      className={
                        "spin" in rest && rest.spin
                          ? "size-4 animate-spin"
                          : "size-4"
                      }
                    />
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Interactive Controls Card */}
          <Card>
            <CardContent className="flex flex-col gap-4 pt-1">
              {/* Buttons Row */}
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm">Button</Button>
                <Button variant="secondary" size="sm">
                  Secondary
                </Button>
                <Button variant="outline" size="sm">
                  Outline
                </Button>
                <Button variant="ghost" size="sm">
                  Ghost
                </Button>
              </div>

              {/* Two-Factor Item */}
              <Item variant="outline" size="sm">
                <ItemContent>
                  <ItemTitle>Two-factor authentication</ItemTitle>
                  <ItemDescription>
                    Verify via email or phone number.
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Button
                    variant={twoFactorEnabled ? "default" : "secondary"}
                    size="sm"
                    onClick={() => setTwoFactorEnabled((prev) => !prev)}
                  >
                    {twoFactorEnabled ? "Enabled" : "Enable"}
                  </Button>
                </ItemActions>
              </Item>

              {/* Slider */}
              <Slider
                value={sliderValue}
                onValueChange={(val) =>
                  setSliderValue(Array.isArray(val) ? [...val] : [val])
                }
                min={0}
                max={100}
                aria-label="Volume threshold"
              />

              {/* Search Input */}
              <div className="relative">
                <Input placeholder="Name" className="pr-9" />
                <MagnifyingGlassIcon className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
              </div>

              {/* Textarea */}
              <Textarea placeholder="Message" rows={3} />

              {/* Badges + Radio + Checkbox */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Badge>Badge</Badge>
                  <Badge variant="secondary">Secondary</Badge>
                  <Badge variant="outline">Outline</Badge>
                </div>
                <div className="flex items-center gap-3">
                  <RadioGroup
                    defaultValue="opt-1"
                    className="flex w-auto flex-row items-center gap-2"
                  >
                    <RadioGroupItem value="opt-1" aria-label="Option 1" />
                    <RadioGroupItem value="opt-2" aria-label="Option 2" />
                  </RadioGroup>
                  <div className="flex items-center gap-2">
                    <Checkbox defaultChecked aria-label="Checked item" />
                    <Checkbox aria-label="Unchecked item" />
                  </div>
                </div>
              </div>

              {/* AlertDialog + ButtonGroup + Switch */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertDialog>
                    <AlertDialogTrigger
                      render={
                        <Button variant="outline" size="sm">
                          Alert Dialog
                        </Button>
                      }
                    />
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>
                          Confirm threshold update?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                          This action tests Base UI AlertDialog rendering and
                          focus handling with preset b7PaZO816h.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction>Continue</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>

                  <ButtonGroup>
                    <Button variant="outline" size="sm">
                      Button Group
                    </Button>
                    <Button
                      variant="outline"
                      size="icon-sm"
                      aria-label="More options"
                    >
                      <CaretDownIcon />
                    </Button>
                  </ButtonGroup>
                </div>

                <Switch
                  checked={switchEnabled}
                  onCheckedChange={setSwitchEnabled}
                  aria-label="Toggle feature"
                />
              </div>
            </CardContent>
          </Card>

          {/* Threshold / Gradient Card */}
          <Card className="overflow-hidden pt-0">
            <div className="h-28 w-full bg-gradient-to-br from-primary/65 via-primary/25 to-muted" />
            <CardContent className="flex flex-col gap-3 pt-4">
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="threshold-input">
                    Alert Threshold (%)
                  </FieldLabel>
                  <Input
                    id="threshold-input"
                    value={thresholdInput}
                    onChange={(e) => setThresholdInput(e.target.value)}
                  />
                </Field>
              </FieldGroup>
              <Button className="w-full">Save Threshold</Button>
            </CardContent>
          </Card>

          {/* Claimable Balance */}
          <Card>
            <CardHeader>
              <CardDescription>Claimable Balance</CardDescription>
              <CardTitle className="text-3xl font-bold tracking-tight tabular-nums">
                $0.00
              </CardTitle>
              <div className="pt-1">
                <Badge variant="secondary">Pending Setup</Badge>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="rounded-lg border border-border/70 bg-muted/25 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Net Royalties</span>
                  <span className="font-medium tabular-nums">$0.00</span>
                </div>
                <div className="mt-2 flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Processing Fee</span>
                  <span className="font-medium tabular-nums">-$0.00</span>
                </div>
                <Separator className="my-2.5" />
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>Total Ready to Claim</span>
                  <span className="tabular-nums">$0.00 USD</span>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Once your bank is connected, balances over $10.00 are
                automatically eligible for monthly distribution on the 15th of
                each month.
              </p>
            </CardContent>
          </Card>

          {/* Preferences Select */}
          <Card>
            <CardHeader>
              <CardTitle>Preferences</CardTitle>
              <CardDescription>
                Manage your account settings and notifications.
              </CardDescription>
              <CardAction>
                <Button variant="ghost" size="icon-xs" aria-label="Close">
                  <XIcon />
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <Field>
                  <FieldLabel>Default Currency</FieldLabel>
                  <Select
                    items={CURRENCY_ITEMS}
                    value={currency}
                    onValueChange={(val) => {
                      if (val) setCurrency(val)
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {CURRENCY_ITEMS.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              </FieldGroup>
            </CardContent>
          </Card>
        </div>

        {/* COLUMN 3 */}
        <div className="flex flex-col gap-4">
          {/* Environment Variables */}
          <Card>
            <CardHeader>
              <CardTitle>Environment Variables</CardTitle>
              <CardDescription>Production · 8 variables</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {ENV_VARS.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-2 rounded-md border border-border/70 bg-muted/25 px-3 py-2 font-mono text-xs"
                >
                  <span className="font-medium text-foreground">
                    {item.key}
                  </span>
                  <span className="truncate text-muted-foreground">
                    {item.secret && showSecrets
                      ? "sk_live_demo_key_9281"
                      : item.value}
                  </span>
                </div>
              ))}
            </CardContent>
            <CardFooter className="justify-between">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowSecrets((prev) => !prev)}
              >
                {showSecrets ? "Hide" : "Edit"}
              </Button>
              <Button size="sm">Deploy</Button>
            </CardFooter>
          </Card>

          {/* Traffic Channels Bar Chart */}
          <Card>
            <CardHeader>
              <CardTitle>Traffic channels</CardTitle>
              <CardDescription>
                Monthly desktop and mobile traffic for the last six
                months—compare volume and mix across platforms.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <ChartContainer config={TRAFFIC_CONFIG} className="h-44 w-full">
                <BarChart data={TRAFFIC_DATA} barGap={4}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="month"
                    tickLine={false}
                    tickMargin={8}
                    axisLine={false}
                  />
                  <ChartTooltip
                    cursor={false}
                    content={<ChartTooltipContent indicator="dot" />}
                  />
                  <Bar
                    dataKey="desktop"
                    fill="var(--color-desktop)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="mobile"
                    fill="var(--color-mobile)"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ChartContainer>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="flex flex-col">
                  <span className="text-[10px] tracking-wider text-muted-foreground uppercase">
                    Desktop
                  </span>
                  <span className="text-sm font-semibold tabular-nums">
                    1,224
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] tracking-wider text-muted-foreground uppercase">
                    Mobile
                  </span>
                  <span className="text-sm font-semibold tabular-nums">
                    860
                  </span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] tracking-wider text-muted-foreground uppercase">
                    Mix Delta
                  </span>
                  <span className="text-sm font-semibold tabular-nums">
                    +42%
                  </span>
                </div>
              </div>
            </CardContent>
            <CardFooter>
              <Button className="w-full">View report</Button>
            </CardFooter>
          </Card>

          {/* Recent Transactions */}
          <Card>
            <CardHeader>
              <CardTitle>Recent Transactions</CardTitle>
              <CardDescription>Your latest account activity.</CardDescription>
              <CardAction>
                <Button variant="outline" size="xs">
                  View all
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent>
              <ItemGroup>
                {TRANSACTIONS.map((tx, idx) => (
                  <React.Fragment key={tx.id}>
                    <Item size="xs" className="px-0 py-1.5">
                      <ItemMedia variant="icon">
                        <div className="flex size-8 items-center justify-center rounded-md border border-border/70 bg-muted/40 text-muted-foreground">
                          <tx.Icon className="size-4" />
                        </div>
                      </ItemMedia>
                      <ItemContent>
                        <ItemTitle>{tx.title}</ItemTitle>
                        <ItemDescription>{tx.category}</ItemDescription>
                      </ItemContent>
                      <div className="flex items-center gap-4 text-xs">
                        <span className="hidden text-muted-foreground sm:inline">
                          {tx.date}
                        </span>
                        <span
                          className={
                            tx.positive
                              ? "font-medium text-primary tabular-nums"
                              : "font-medium text-foreground tabular-nums"
                          }
                        >
                          {tx.amount}
                        </span>
                      </div>
                    </Item>
                    {idx < TRANSACTIONS.length - 1 ? <Separator /> : null}
                  </React.Fragment>
                ))}
              </ItemGroup>
            </CardContent>
          </Card>

          {/* Mini Navigation + Breadcrumb */}
          <div className="grid grid-cols-2 gap-3">
            <Card className="py-3">
              <CardContent className="flex flex-col gap-1 px-3">
                <span className="px-2 pb-1 text-[11px] font-medium text-muted-foreground">
                  Overview
                </span>
                {[
                  { id: "dashboard", label: "Dashboard", Icon: SquaresFourIcon },
                  {
                    id: "transactions",
                    label: "Transactions",
                    Icon: ArrowsLeftRightIcon,
                  },
                  { id: "investments", label: "Investments", Icon: TrendUpIcon },
                  { id: "accounts", label: "Accounts", Icon: BankIcon },
                  { id: "spending", label: "Spending", Icon: WalletIcon },
                ].map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveNav(id)}
                    className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                      activeNav === id
                        ? "bg-muted font-medium text-foreground"
                        : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                    }`}
                  >
                    <Icon className="size-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </CardContent>
            </Card>

            <Card className="py-3">
              <CardContent className="flex flex-col gap-1 px-3">
                <span className="px-2 pb-1 text-[11px] font-medium text-muted-foreground">
                  Account
                </span>
                {[
                  { id: "profile", label: "Profile", Icon: UserIcon },
                  { id: "billing", label: "Billing", Icon: CreditCardIcon },
                  { id: "notifications", label: "Notifications", Icon: BellIcon },
                  { id: "security", label: "Security", Icon: ShieldCheckIcon },
                  { id: "appearance", label: "Appearance", Icon: PaletteIcon },
                ].map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveAccountNav(id)}
                    className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                      activeAccountNav === id
                        ? "bg-muted font-medium text-foreground"
                        : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                    }`}
                  >
                    <Icon className="size-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                ))}
              </CardContent>
            </Card>
          </div>
        </div>

        {/* COLUMN 4 */}
        <div className="flex flex-col gap-4">
          {/* Skeleton Loading Card */}
          <Card>
            <CardContent className="flex flex-col gap-3 pt-2">
              <div className="flex items-center gap-3">
                <Skeleton className="size-10 rounded-full" />
                <div className="flex flex-1 flex-col gap-2">
                  <Skeleton className="h-3.5 w-3/5" />
                  <Skeleton className="h-3 w-2/5" />
                </div>
              </div>
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-4/5" />
              <div className="flex gap-2 pt-1">
                <Skeleton className="h-8 w-20 rounded-md" />
                <Skeleton className="h-8 w-24 rounded-md" />
              </div>
            </CardContent>
          </Card>

          {/* Browser Share Donut Chart */}
          <Card>
            <CardHeader>
              <CardTitle>Browser Share</CardTitle>
              <CardDescription>January - June 2026</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <ChartContainer
                config={BROWSER_CONFIG}
                className="mx-auto aspect-square h-44"
              >
                <PieChart>
                  <ChartTooltip
                    cursor={false}
                    content={<ChartTooltipContent hideLabel />}
                  />
                  <Pie
                    data={BROWSER_DATA}
                    dataKey="visitors"
                    nameKey="browser"
                    innerRadius={48}
                    outerRadius={66}
                    strokeWidth={0}
                  >
                    {BROWSER_DATA.map((entry) => (
                      <Cell key={entry.browser} fill={entry.fill} />
                    ))}
                    <Label
                      content={({ viewBox }) => {
                        if (viewBox && "cx" in viewBox && "cy" in viewBox) {
                          return (
                            <text
                              x={viewBox.cx}
                              y={viewBox.cy}
                              textAnchor="middle"
                              dominantBaseline="middle"
                            >
                              <tspan
                                x={viewBox.cx}
                                y={viewBox.cy}
                                className="fill-foreground text-xl font-bold"
                              >
                                {totalVisitors}
                              </tspan>
                              <tspan
                                x={viewBox.cx}
                                y={(viewBox.cy ?? 0) + 18}
                                className="fill-muted-foreground text-xs"
                              >
                                Visitors
                              </tspan>
                            </text>
                          )
                        }
                        return null
                      }}
                    />
                  </Pie>
                </PieChart>
              </ChartContainer>

              <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-muted-foreground">
                <span>Chrome</span>
                <span>Edge</span>
                <span>Firefox</span>
                <span>Safari</span>
              </div>

              <Progress value={28}>
                <ProgressLabel className="text-xs">Firefox</ProgressLabel>
                <ProgressValue className="text-xs" />
              </Progress>
            </CardContent>
          </Card>

          {/* No Team Members Empty + Avatars */}
          <Card>
            <CardContent className="p-2">
              <Empty className="p-6">
                <EmptyHeader>
                  <AvatarGroup>
                    <Avatar size="lg">
                      <AvatarFallback>CN</AvatarFallback>
                    </Avatar>
                    <Avatar size="lg">
                      <AvatarFallback>LR</AvatarFallback>
                    </Avatar>
                    <Avatar size="lg">
                      <AvatarFallback>ER</AvatarFallback>
                    </Avatar>
                  </AvatarGroup>
                  <EmptyTitle className="mt-2 text-base">
                    No Team Members
                  </EmptyTitle>
                  <EmptyDescription>
                    Invite your team to collaborate on this project.
                  </EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button size="sm">Invite Members</Button>
                </EmptyContent>
              </Empty>
            </CardContent>
          </Card>

          {/* Savings Goal + Report */}
          <Card>
            <CardHeader>
              <CardTitle className="text-base">$1,000 scheduled</CardTitle>
              <CardDescription>Recurring weekly</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Progress value={68} />
              <Button className="w-full">View Full Report</Button>
            </CardContent>
          </Card>

          {/* Breadcrumb & Payment Items */}
          <Card>
            <CardContent className="flex flex-col gap-3 pt-2">
              <Breadcrumb>
                <BreadcrumbList>
                  <BreadcrumbItem>
                    <BreadcrumbLink href="#">Home</BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem>
                    <BreadcrumbEllipsis />
                  </BreadcrumbItem>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem>
                    <BreadcrumbPage>Payments</BreadcrumbPage>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>

              <Item variant="outline" size="sm">
                <ItemMedia variant="icon">
                  <QuestionIcon />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>Change transfer limit</ItemTitle>
                  <ItemDescription>
                    Adjust how much you can send from your balance.
                  </ItemDescription>
                </ItemContent>
              </Item>

              <Item variant="outline" size="sm">
                <ItemMedia variant="icon">
                  <CreditCardIcon />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>Scheduled transfers</ItemTitle>
                  <ItemDescription>
                    Set up a transfer to send on a later date.
                  </ItemDescription>
                </ItemContent>
              </Item>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  )
}
