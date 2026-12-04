const WITA_TIMEZONE = "Asia/Makassar"

const dateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: WITA_TIMEZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
})

const dateShortFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: WITA_TIMEZONE,
  day: "2-digit",
  month: "short",
})

const timeFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: WITA_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
})

const timeShortFormatter = new Intl.DateTimeFormat("id-ID", {
  timeZone: WITA_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
})

export function formatDateTimeWita(iso: string | null | undefined): string {
  if (!iso) {
    return "—"
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return "—"
  }
  return `${dateTimeFormatter.format(date)} WITA`
}

export function formatDateShortWita(iso: string | null | undefined): string {
  if (!iso) {
    return "—"
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return "—"
  }
  return dateShortFormatter.format(date)
}

export function formatTimeWita(iso: string | null | undefined): string {
  if (!iso) {
    return "—"
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return "—"
  }
  return timeFormatter.format(date)
}

export function formatTimeShortWita(iso: string | null | undefined): string {
  if (!iso) {
    return "—"
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return "—"
  }
  return timeShortFormatter.format(date)
}

export function formatUidSpaced(uid: string | null | undefined): string {
  if (!uid) {
    return "—"
  }
  return uid.match(/.{1,2}/g)?.join(" ") ?? uid
}
