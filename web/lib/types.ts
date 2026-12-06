export type DeviceMode = "TRANSAKSI" | "REGISTRASI"
export type RegistrationTarget = "MEMBER" | "BOOK"
export type BookStatus = "TERSEDIA" | "DIPINJAM"
export type LoanStatus = "DIPINJAM" | "DIKEMBALIKAN" | "TERLAMBAT"

export type BuzzerPattern = "NONE" | "SHORT_1" | "SHORT_2" | "LONG_1" | "FAST_3"
export type LedPattern =
  | "OFF"
  | "GREEN_BLINK"
  | "GREEN_SOLID"
  | "RED_BLINK"
  | "RED_SOLID"

export type ScanAction =
  | "REGISTERED_UID"
  | "WAIT_BOOK"
  | "SUCCESS"
  | "RETURN_LATE"
  | "DENIED"
  | "SESSION_CANCELLED"

export type RfidTagType = "EKTP" | "STICKER" | "UNKNOWN"

export interface MemberRecord {
  id: number
  uid_ktp: string
  nama: string
  nim: string
  created_at: string
  active_loan_count: number
}

export interface BookRecord {
  id: number
  uid_buku: string
  judul: string
  kode_rak: string
  status: BookStatus
  created_at: string
  current_borrower_name: string | null
  current_borrower_nim: string | null
}

export interface LoanRecord {
  id: number
  member_id: number
  book_id: number
  member_nama: string
  member_nim: string
  uid_ktp: string
  book_judul: string
  book_kode_rak: string
  uid_buku: string
  borrowed_at: string
  due_at: string
  returned_at: string | null
  status: LoanStatus
  is_overdue: boolean
  overdue_days: number
}

export interface TelemetryPoint {
  id: number
  temperature: number
  humidity: number
  is_alert: boolean
  recorded_at: string
}

export interface DeviceStateSnapshot {
  mode: DeviceMode
  registration_target: RegistrationTarget | null
  mode_expires_at: string | null
  mode_remaining_seconds: number
  mute_alarm: boolean
  test_buzzer_pending: boolean
  humidity_threshold: number
  temp_threshold: number
  loan_duration_days: number
  max_active_loans: number
  env_alert_active: boolean
  last_alert_sent_at: string | null
  last_scanned_uid: string | null
  last_scanned_tag_type: RfidTagType | null
  last_scanned_sak: string | null
  last_scanned_at: string | null
  last_seen_at: string | null
  online: boolean
  last_scan_action: ScanAction | null
  last_oled_title: string | null
  last_oled_detail: string | null
  last_buzzer: BuzzerPattern | null
  last_led: LedPattern | null
  reg_captured_uid: string | null
  reg_captured_tag_type: RfidTagType | null
  reg_captured_sak: string | null
  reg_captured_target: RegistrationTarget | null
  reg_captured_at: string | null
  telegram_configured: boolean
}

export type ActivityCategory =
  | "BORROW"
  | "RETURN"
  | "LATE_RETURN"
  | "DENIED"
  | "REGISTER"
  | "ALERT"
  | "RECOVERY"
  | "CONTROL"

export interface ActivityEvent {
  id: string
  category: ActivityCategory
  title: string
  detail: string
  created_at: string
}

export interface DashboardKpi {
  total_members: number
  total_books: number
  available_books: number
  active_loans: number
  overdue_loans: number
  latest_temperature: number | null
  latest_humidity: number | null
  latest_recorded_at: string | null
}

export interface DashboardSnapshot {
  generated_at: string
  kpi: DashboardKpi
  device: DeviceStateSnapshot
  telemetry: TelemetryPoint[]
  telemetry_chart?: TelemetryPoint[]
  loans: LoanRecord[]
  members: MemberRecord[]
  books: BookRecord[]
  activities: ActivityEvent[]
}

export interface ScanResponse {
  ok: boolean
  action: ScanAction
  tag_type?: RfidTagType | null
  active_member_uid: string | null
  active_member_name: string | null
  oled_title: string
  oled_detail: string
  buzzer: BuzzerPattern
  led: LedPattern
  message: string
}

export interface DeviceSyncResponse {
  mode: DeviceMode
  registration_target: RegistrationTarget | null
  mute_alarm: boolean
  test_buzzer: boolean
  humidity_threshold: number
  temp_threshold: number
  env_alert_active: boolean
}
