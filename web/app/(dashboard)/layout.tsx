import { DashboardShell } from "@/components/dashboard/dashboard-shell"
import { getDashboardSnapshot } from "@/lib/library-service"

export const dynamic = "force-dynamic"

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const initialData = getDashboardSnapshot()
  return <DashboardShell initialData={initialData}>{children}</DashboardShell>
}
