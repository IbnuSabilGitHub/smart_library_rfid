"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  ArrowsLeftRightIcon,
  BookOpenIcon,
  BooksIcon,
  SlidersHorizontalIcon,
  SquaresFourIcon,
  UsersIcon,
  WifiHighIcon,
  WifiSlashIcon,
  WrenchIcon,
} from "@phosphor-icons/react"

import { useDashboard } from "@/components/dashboard/dashboard-provider"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar"

export function AppSidebar() {
  const pathname = usePathname()
  const { isMobile, setOpenMobile } = useSidebar()
  const { snapshot } = useDashboard()
  const { device, kpi } = snapshot

  const closeOnMobile = () => {
    if (isMobile) {
      setOpenMobile(false)
    }
  }

  const navGroups = [
    {
      label: "Utama",
      items: [
        {
          title: "Beranda",
          href: "/",
          icon: SquaresFourIcon,
          badge: undefined as string | number | undefined,
        },
        {
          title: "Peminjaman",
          href: "/peminjaman",
          icon: ArrowsLeftRightIcon,
          badge: kpi.active_loans > 0 ? kpi.active_loans : undefined,
        },
      ],
    },
    {
      label: "Data Master",
      items: [
        {
          title: "Anggota",
          href: "/anggota",
          icon: UsersIcon,
          badge: kpi.total_members,
        },
        {
          title: "Koleksi Buku",
          href: "/buku",
          icon: BookOpenIcon,
          badge: kpi.total_books,
        },
      ],
    },
    {
      label: "Pengaturan",
      items: [
        {
          title: "Pengaturan",
          href: "/pengaturan",
          icon: SlidersHorizontalIcon,
          badge: device.env_alert_active ? "Waspada" : undefined,
        },
      ],
    },
  ]

  const modeBadge =
    device.mode === "REGISTRASI"
      ? "Pindai"
      : device.test_buzzer_pending
        ? "Uji"
        : undefined

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              tooltip="Perpustakaan UMKT"
              render={<Link href="/" onClick={closeOnMobile} />}
            >
              <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                <BooksIcon weight="duotone" />
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-heading font-semibold">
                  Perpustakaan UMKT
                </span>
                <span className="truncate text-xs text-sidebar-foreground/70">
                  Sistem Sirkulasi Buku
                </span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarSeparator />

      <SidebarContent>
        {navGroups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const Icon = item.icon
                  const isActive =
                    item.href === "/"
                      ? pathname === "/"
                      : pathname.startsWith(item.href)

                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        isActive={isActive}
                        tooltip={item.title}
                        render={<Link href={item.href} onClick={closeOnMobile} />}
                      >
                        <Icon />
                        <span>{item.title}</span>
                      </SidebarMenuButton>
                      {item.badge !== undefined ? (
                        <SidebarMenuBadge>{item.badge}</SidebarMenuBadge>
                      ) : null}
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarSeparator />

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="sm"
              isActive={pathname.startsWith("/teknis")}
              tooltip="Diagnostik & Uji Alat"
              render={<Link href="/teknis" onClick={closeOnMobile} />}
            >
              <WrenchIcon />
              <span>Diagnostik &amp; Uji Alat</span>
            </SidebarMenuButton>
            {modeBadge ? <SidebarMenuBadge>{modeBadge}</SidebarMenuBadge> : null}
          </SidebarMenuItem>

          <SidebarMenuItem>
            <SidebarMenuButton
              size="sm"
              tooltip={
                device.online ? "Alat Pemindai Siap" : "Alat Pemindai Terputus"
              }
              render={<Link href="/teknis" onClick={closeOnMobile} />}
            >
              {device.online ? <WifiHighIcon /> : <WifiSlashIcon />}
              <span className="flex-1 truncate">
                {device.online ? "Alat Siap" : "Alat Terputus"}
              </span>
            </SidebarMenuButton>
            {kpi.latest_temperature !== null && kpi.latest_humidity !== null ? (
              <SidebarMenuBadge className="font-mono text-[11px]">
                {kpi.latest_temperature.toFixed(0)}°C /{" "}
                {kpi.latest_humidity.toFixed(0)}%
              </SidebarMenuBadge>
            ) : null}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  )
}
