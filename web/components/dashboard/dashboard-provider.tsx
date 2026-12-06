"use client"

import * as React from "react"

import { toast } from "@/components/ui/toast"
import type {
  DashboardSnapshot,
  RegistrationTarget,
  RfidTagType,
  ScanAction,
} from "@/lib/types"

export interface RegScanEvent {
  uid: string
  tagType: RfidTagType | null
  sak: string | null
  action: ScanAction | null
  oledTitle: string | null
  oledDetail: string | null
  registrationTarget: RegistrationTarget | null
}

type RegScanListener = (event: RegScanEvent) => void

interface DashboardContextValue {
  snapshot: DashboardSnapshot
  isRefreshing: boolean
  isControlling: boolean
  refreshNow: (showSpinner?: boolean) => Promise<void>
  sendDeviceControl: (
    payload: Record<string, unknown>,
    successTitle: string,
    successDetail?: string
  ) => Promise<boolean>
  subscribeRegScan: (listener: RegScanListener) => () => void
}

const DashboardContext = React.createContext<DashboardContextValue | null>(null)

export function DashboardProvider({
  initialData,
  children,
}: {
  initialData: DashboardSnapshot
  children: React.ReactNode
}) {
  const [snapshot, setSnapshot] = React.useState<DashboardSnapshot>(initialData)
  const [isRefreshing, setIsRefreshing] = React.useState(false)
  const [isControlling, setIsControlling] = React.useState(false)

  const lastHandledScanRef = React.useRef<string | null>(
    initialData.device.last_scanned_at
  )
  const listenersRef = React.useRef<Set<RegScanListener>>(new Set())

  const subscribeRegScan = React.useCallback((listener: RegScanListener) => {
    listenersRef.current.add(listener)
    return () => {
      listenersRef.current.delete(listener)
    }
  }, [])

  const applySnapshot = React.useCallback((next: DashboardSnapshot) => {
    setSnapshot(next)

    const scanAt = next.device.last_scanned_at
    const scanUid = next.device.last_scanned_uid
    if (scanAt && scanAt !== lastHandledScanRef.current) {
      lastHandledScanRef.current = scanAt
      if (next.device.mode === "REGISTRASI" && scanUid) {
        const event: RegScanEvent = {
          uid: scanUid,
          tagType: next.device.last_scanned_tag_type,
          sak: next.device.last_scanned_sak,
          action: next.device.last_scan_action,
          oledTitle: next.device.last_oled_title,
          oledDetail: next.device.last_oled_detail,
          registrationTarget: next.device.registration_target,
        }
        listenersRef.current.forEach((listener) => listener(event))
      }
    }
  }, [])

  const refreshNow = React.useCallback(
    async (showSpinner = false) => {
      if (showSpinner) {
        setIsRefreshing(true)
      }
      try {
        const response = await fetch("/api/dashboard", { cache: "no-store" })
        if (!response.ok) {
          return
        }
        const next = (await response.json()) as DashboardSnapshot
        applySnapshot(next)
      } catch {
        // Silent transient polling failure
      } finally {
        if (showSpinner) {
          setIsRefreshing(false)
        }
      }
    },
    [applySnapshot]
  )

  const sendDeviceControl = React.useCallback(
    async (
      payload: Record<string, unknown>,
      successTitle: string,
      successDetail?: string
    ) => {
      setIsControlling(true)
      try {
        const response = await fetch("/api/device/control", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        })
        const data = (await response.json()) as {
          ok?: boolean
          message?: string
        }

        if (!response.ok || !data.ok) {
          toast.add({
            type: "error",
            title: "Gagal memperbarui kendali",
            description: data.message ?? "Periksa koneksi server.",
          })
          return false
        }

        toast.add({
          type: "success",
          title: successTitle,
          description: successDetail,
        })
        await refreshNow(false)
        return true
      } catch {
        toast.add({
          type: "error",
          title: "Koneksi gagal",
          description: "Tidak dapat terhubung ke server. Periksa koneksi jaringan Anda.",
        })
        return false
      } finally {
        setIsControlling(false)
      }
    },
    [refreshNow]
  )

  React.useEffect(() => {
    let active = true
    let controller: AbortController | null = null

    const poll = async () => {
      if (!active || document.hidden) {
        return
      }
      controller?.abort()
      controller = new AbortController()
      try {
        const response = await fetch("/api/dashboard", {
          cache: "no-store",
          signal: controller.signal,
        })
        if (!response.ok || !active) {
          return
        }
        const next = (await response.json()) as DashboardSnapshot
        if (active) {
          applySnapshot(next)
        }
      } catch {
        // Aborted or offline
      }
    }

    const intervalId = window.setInterval(poll, 2000)
    const onVisibilityChange = () => {
      if (!document.hidden) {
        void poll()
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange)

    return () => {
      active = false
      controller?.abort()
      window.clearInterval(intervalId)
      document.removeEventListener("visibilitychange", onVisibilityChange)
    }
  }, [applySnapshot])

  const value = React.useMemo<DashboardContextValue>(
    () => ({
      snapshot,
      isRefreshing,
      isControlling,
      refreshNow,
      sendDeviceControl,
      subscribeRegScan,
    }),
    [
      snapshot,
      isRefreshing,
      isControlling,
      refreshNow,
      sendDeviceControl,
      subscribeRegScan,
    ]
  )

  return (
    <DashboardContext.Provider value={value}>
      {children}
    </DashboardContext.Provider>
  )
}

export function useDashboard(): DashboardContextValue {
  const ctx = React.useContext(DashboardContext)
  if (!ctx) {
    throw new Error("useDashboard must be used within DashboardProvider.")
  }
  return ctx
}
