export type AvailabilityStatus = 'available' | 'negotiable' | 'unavailable';

export type TimedSlot = {
  startTime: string;
  endTime: string;
  status: AvailabilityStatus;
};

export type WeeklyAvailabilitySlot = TimedSlot & {
  dayOfWeek: number;
};

export type AvailabilityCell = {
  startAt: string;
  endAt: string;
  viewKey: string;
  status: AvailabilityStatus;
};

export type TeamCellColor = 'green' | 'blue' | 'orange' | 'yellow' | 'red';

const TIME_RE = /^(\d{2}):(\d{2})$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

export function resolveIntlTimeZone(timeZone?: string | null): string {
  const trimmed = (timeZone ?? '').trim();
  if (!trimmed || /^UTC$/i.test(trimmed)) return 'UTC';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: trimmed }).format(new Date());
    return trimmed;
  } catch {
    return 'UTC';
  }
}

export function parseHm(value: string): { h: number; m: number } | null {
  const match = TIME_RE.exec(value.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const min = Number(match[2]);
  if (h > 23 || min > 59) return null;
  return { h, m: min };
}

export function parseDateKey(value: string): { y: number; mo: number; d: number } | null {
  const match = DATE_RE.exec(value.trim());
  if (!match) return null;
  return { y: Number(match[1]), mo: Number(match[2]), d: Number(match[3]) };
}

export function dateKeyInZone(at: Date, timeZone: string): string {
  const zone = resolveIntlTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(at);
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function hmInZone(at: Date, timeZone: string): string {
  const zone = resolveIntlTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value ?? '00';
  return `${get('hour')}:${get('minute')}`;
}

export function utcOffsetMinutes(timeZone: string, at = new Date()): number | null {
  const zone = resolveIntlTimeZone(timeZone);
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'shortOffset',
    }).formatToParts(at);
    const tzName = parts.find((p) => p.type === 'timeZoneName')?.value;
    if (!tzName) return null;
    if (/^(UTC|GMT)$/i.test(tzName)) return 0;
    const match = /([+-])(\d{1,2})(?::(\d{2}))?/.exec(tzName.replace('GMT', 'UTC'));
    if (!match) return null;
    const sign = match[1] === '-' ? -1 : 1;
    return sign * (Number(match[2]) * 60 + Number(match[3] ?? 0));
  } catch {
    return null;
  }
}

export function wallToUtc(dateKey: string, hm: string, timeZone: string): Date | null {
  const date = parseDateKey(dateKey);
  const time = parseHm(hm);
  if (!date || !time) return null;
  const asUtc = Date.UTC(date.y, date.mo - 1, date.d, time.h, time.m, 0, 0);
  const zone = resolveIntlTimeZone(timeZone);
  let offset = utcOffsetMinutes(zone, new Date(asUtc)) ?? 0;
  let instant = asUtc - offset * 60_000;
  const offset2 = utcOffsetMinutes(zone, new Date(instant));
  if (offset2 != null && offset2 !== offset) instant = asUtc - offset2 * 60_000;
  return new Date(instant);
}

export function mergeSlots<T extends TimedSlot>(slots: T[]): T[] {
  const sorted = [...slots].sort((a, b) =>
    a.startTime === b.startTime
      ? a.endTime.localeCompare(b.endTime)
      : a.startTime.localeCompare(b.startTime),
  );
  const out: T[] = [];
  for (const slot of sorted) {
    if (slot.endTime <= slot.startTime) continue;
    const prev = out[out.length - 1];
    if (prev && prev.status === slot.status && prev.endTime >= slot.startTime) {
      if (slot.endTime > prev.endTime) prev.endTime = slot.endTime;
      continue;
    }
    out.push({ ...slot });
  }
  return out;
}

export function mergeWeeklySlots(slots: WeeklyAvailabilitySlot[]): WeeklyAvailabilitySlot[] {
  const byDay = new Map<number, WeeklyAvailabilitySlot[]>();
  for (const slot of slots) {
    const list = byDay.get(slot.dayOfWeek) ?? [];
    list.push(slot);
    byDay.set(slot.dayOfWeek, list);
  }
  const out: WeeklyAvailabilitySlot[] = [];
  for (const dayOfWeek of [...byDay.keys()].sort((a, b) => a - b)) {
    for (const slot of mergeSlots(byDay.get(dayOfWeek) ?? [])) {
      out.push({
        dayOfWeek,
        startTime: slot.startTime,
        endTime: slot.endTime,
        status: slot.status as WeeklyAvailabilitySlot['status'],
      });
    }
  }
  return out;
}

export function slotsForDay(input: {
  dayOfWeek: number;
  weekly: WeeklyAvailabilitySlot[];
  override?: TimedSlot[] | null;
}): TimedSlot[] {
  if (input.override) {
    return mergeSlots(input.override.map((s) => ({
      startTime: s.startTime,
      endTime: s.endTime,
      status: s.status,
    })));
  }
  return mergeSlots(
    input.weekly
      .filter((s) => s.dayOfWeek === input.dayOfWeek)
      .map((s) => ({
        startTime: s.startTime,
        endTime: s.endTime,
        status: s.status,
      })),
  );
}

function statusAtHm(slots: TimedSlot[], hm: string): AvailabilityStatus {
  for (const slot of slots) {
    if (hm >= slot.startTime && hm < slot.endTime) return slot.status;
  }
  return 'unavailable';
}

export function eachDateKey(from: string, to: string): string[] {
  const a = parseDateKey(from);
  const b = parseDateKey(to);
  if (!a || !b) return [];
  const out: string[] = [];
  const cursor = new Date(Date.UTC(a.y, a.mo - 1, a.d));
  const end = new Date(Date.UTC(b.y, b.mo - 1, b.d));
  while (cursor <= end) {
    out.push(`${cursor.getUTCFullYear()}-${pad2(cursor.getUTCMonth() + 1)}-${pad2(cursor.getUTCDate())}`);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

function weekdayInZone(at: Date, timeZone: string): number {
  const map: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  const w = new Intl.DateTimeFormat('en-US', {
    timeZone: resolveIntlTimeZone(timeZone),
    weekday: 'short',
  }).format(at);
  return map[w] ?? 0;
}

export function buildUserCalendarCells(input: {
  from: string;
  to: string;
  viewTimezone: string;
  userTimezone: string;
  weekly: WeeklyAvailabilitySlot[];
  overridesByDate: Map<string, TimedSlot[]>;
}): AvailabilityCell[] {
  const viewTz = resolveIntlTimeZone(input.viewTimezone);
  const userTz = resolveIntlTimeZone(input.userTimezone);
  const cells: AvailabilityCell[] = [];

  for (const viewDate of eachDateKey(input.from, input.to)) {
    for (let minutes = 0; minutes < 24 * 60; minutes += 30) {
      const h = Math.floor(minutes / 60);
      const m = minutes % 60;
      const hm = `${pad2(h)}:${pad2(m)}`;
      const startUtc = wallToUtc(viewDate, hm, viewTz);
      if (!startUtc) continue;
      const endUtc = new Date(startUtc.getTime() + 30 * 60_000);
      const userDate = dateKeyInZone(startUtc, userTz);
      const userHm = hmInZone(startUtc, userTz);
      const noon = wallToUtc(userDate, '12:00', userTz) ?? startUtc;
      const dow = weekdayInZone(noon, userTz);
      const slots = slotsForDay({
        dayOfWeek: dow,
        weekly: input.weekly,
        override: input.overridesByDate.get(userDate) ?? null,
      });
      cells.push({
        startAt: startUtc.toISOString(),
        endAt: endUtc.toISOString(),
        viewKey: `${viewDate}T${hm}`,
        status: statusAtHm(slots, userHm),
      });
    }
  }
  return cells;
}

export function teamCellColor(input: {
  rosterCount: number;
  teamSize: number;
  available: number;
  negotiable: number;
}): TeamCellColor {
  const R = input.rosterCount;
  const N = Math.min(input.teamSize, R);
  const A = input.available;
  const G = input.negotiable;
  const OK = A + G;
  if (R <= 0 || OK === 0) return 'red';
  const almostAll = A >= Math.ceil(0.75 * R);
  if (R > input.teamSize) {
    if (A === R) return 'green';
    if (almostAll && OK === R) return 'blue';
    if (OK >= N) return 'orange';
    return 'yellow';
  }
  if (A === R) return 'green';
  if (almostAll && OK === R) return 'blue';
  return 'yellow';
}

export function aggregateTeamCalendarCells(input: {
  memberCells: Array<{
    user_id: number;
    name: string;
    player_id?: number;
    cells: AvailabilityCell[];
  }>;
  teamSize: number;
}) {
  const rosterCount = input.memberCells.length;
  const byKey = new Map<string, {
    viewKey: string;
    startAt: string;
    endAt: string;
    available: number;
    negotiable: number;
    unavailable: number;
    players: Array<{ player_id: number; user_id: number; name: string; status: AvailabilityStatus }>;
  }>();

  for (const member of input.memberCells) {
    for (const cell of member.cells) {
      let row = byKey.get(cell.viewKey);
      if (!row) {
        row = {
          viewKey: cell.viewKey,
          startAt: cell.startAt,
          endAt: cell.endAt,
          available: 0,
          negotiable: 0,
          unavailable: 0,
          players: [],
        };
        byKey.set(cell.viewKey, row);
      }
      if (cell.status === 'available') row.available += 1;
      else if (cell.status === 'negotiable') row.negotiable += 1;
      else row.unavailable += 1;
      row.players.push({
        player_id: member.player_id ?? member.user_id,
        user_id: member.user_id,
        name: member.name,
        status: cell.status,
      });
    }
  }

  return [...byKey.values()]
    .sort((a, b) => a.viewKey.localeCompare(b.viewKey))
    .map((row) => ({
      ...row,
      color: teamCellColor({
        rosterCount,
        teamSize: input.teamSize,
        available: row.available,
        negotiable: row.negotiable,
      }),
    }));
}

export function dateOverridesMap(value: unknown): Map<string, TimedSlot[]> {
  const map = new Map<string, TimedSlot[]>();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return map;
  for (const [date, slots] of Object.entries(value as Record<string, unknown>)) {
    if (!Array.isArray(slots)) continue;
    const parsed = slots.flatMap((slot) => {
      if (!slot || typeof slot !== 'object' || Array.isArray(slot)) return [];
      const entry = slot as Record<string, unknown>;
      if (typeof entry.startTime !== 'string' || typeof entry.endTime !== 'string') return [];
      const status: AvailabilityStatus =
        entry.status === 'available' || entry.status === 'negotiable' || entry.status === 'unavailable'
          ? entry.status
          : 'unavailable';
      return [{ startTime: entry.startTime, endTime: entry.endTime, status } satisfies TimedSlot];
    });
    map.set(date, parsed);
  }
  return map;
}

export function weeklyFromRecurrence(value: unknown): WeeklyAvailabilitySlot[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  const weekly = (value as Record<string, unknown>).weekly;
  if (!Array.isArray(weekly)) return [];
  return weekly.flatMap((slot) => {
    if (!slot || typeof slot !== 'object' || Array.isArray(slot)) return [];
    const entry = slot as Record<string, unknown>;
    if (typeof entry.dayOfWeek !== 'number' || typeof entry.startTime !== 'string' || typeof entry.endTime !== 'string') {
      return [];
    }
    if (entry.status !== 'available' && entry.status !== 'negotiable') return [];
    return [{
      dayOfWeek: entry.dayOfWeek,
      startTime: entry.startTime,
      endTime: entry.endTime,
      status: entry.status,
    }];
  });
}
