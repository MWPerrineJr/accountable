import { format, formatDistanceToNowStrict, isToday, isYesterday } from 'date-fns'
import { daysFrom, parseIsoDate } from './periods'

/** A date from the API as "15 Jan 2027". */
export function formatDate(value: string): string {
  return format(parseIsoDate(value), 'd MMM yyyy')
}

/** An activity's time, such as "32 min ago", "Yesterday" or "3 Dec 2026". */
export function formatWhen(value: string, now: Date = new Date()): string {
  const moment = new Date(value)
  if (moment > now) return format(moment, 'd MMM yyyy, HH:mm')
  if (isToday(moment)) {
    const minutes = (now.getTime() - moment.getTime()) / 60_000
    return minutes < 1 ? 'Just now' : formatDistanceToNowStrict(moment, { addSuffix: true })
  }
  if (isYesterday(moment)) return 'Yesterday'
  return format(moment, 'd MMM yyyy')
}

/** How late a follow-up is, or when it's due: "7 days late", "Today", "Thu 10 Dec". */
export function describeDue(value: string, today: Date = new Date()): string {
  const days = daysFrom(today, parseIsoDate(value))
  if (days < 0) return `${-days} ${days === -1 ? 'day' : 'days'} late`
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  return format(parseIsoDate(value), 'EEE d MMM')
}

/** A count with its word, singular or plural: "1 deal", "4 deals". */
export function plural(count: number, one: string, many: string = `${one}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`
}

/** The local time now, for a datetime-local input. */
export function nowForInput(): string {
  return format(new Date(), "yyyy-MM-dd'T'HH:mm")
}

/** A UTC timestamp from the API, which doesn't always say that it's UTC. */
function utcMoment(value: string): Date {
  return new Date(value.endsWith('Z') ? value : `${value}Z`)
}

/** A UTC timestamp from the API, such as a deal's created time, as a local "15 Jan 2027". */
export function formatUtcDate(value: string): string {
  return format(utcMoment(value), 'd MMM yyyy')
}

/**
 * When something happened, for the middle of a sentence: "just now", "2 hours ago", "3 Dec 2026".
 * The server's clock can be ahead of this one, so a time that's still to come reads as "just now".
 */
export function formatPast(value: string): string {
  const now = new Date()
  const moment = utcMoment(value)
  const when = formatWhen((moment > now ? now : moment).toISOString(), now)
  return when.charAt(0).toLowerCase() + when.slice(1)
}
