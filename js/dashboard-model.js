// Dashboard model: pure aggregation over store state. No DOM, no clock (todayISO is passed in).
// Rules: approval.md (Data, D1, D2, D4). Archived patients and their appointments are excluded everywhere.

import { addDays, weekdayIndex } from "./lib.js";
import { remindersFor } from "./domain.js";

const UPCOMING_DAYS = 7;
const UPCOMING_LIMIT = 5;
const WINDOW_BEFORE = 6;
const WINDOW_AFTER = 7;

// Date first, then time. Missing or blank time sorts after timed rows on the same date. Never returns NaN.
function byDateTime(x, y) {
  const dx = String(x.date ?? "");
  const dy = String(y.date ?? "");
  if (dx !== dy) return dx < dy ? -1 : 1;
  const tx = String(x.time ?? "").trim();
  const ty = String(y.time ?? "").trim();
  if (tx === ty) return 0;
  if (!tx) return 1;
  if (!ty) return -1;
  return tx < ty ? -1 : 1;
}

export function dashboardModel(state, todayISO, options = {}) {
  const today = todayISO;
  const patientById = new Map(state.patients.map((p) => [p.id, p]));
  const appts = state.appointments.filter((a) => {
    const p = patientById.get(a.patientId);
    return Boolean(p) && !p.archived;
  });
  const row = (a) => ({
    id: a.id,
    date: a.date,
    time: a.time,
    patientId: a.patientId,
    patientName: patientById.get(a.patientId).name,
    reason: a.reason,
    status: a.status,
  });

  // KPIs (D1: upcoming = scheduled and after today, so it does not repeat Today's list).
  const activePatients = state.patients.filter((p) => !p.archived).length;
  const scheduled = appts.filter((a) => a.status === "scheduled");
  const kpis = {
    activePatients,
    archivedPatients: state.patients.length - activePatients,
    visitsToday: scheduled.filter((a) => a.date === today).length,
    upcoming7: scheduled.filter((a) => a.date > today && a.date <= addDays(today, UPCOMING_DAYS)).length,
    overdue: scheduled.filter((a) => a.date < today).length,
  };

  // Chart A (D2): non-cancelled appointments per day, 14 days from today-6 to today+7.
  const notCancelled = appts.filter((a) => a.status !== "cancelled");
  const visitsOverTime = [];
  for (let off = -WINDOW_BEFORE; off <= WINDOW_AFTER; off += 1) {
    const date = addDays(today, off);
    visitsOverTime.push({ date, count: notCancelled.filter((a) => a.date === date).length });
  }

  // Chart B (D2): totals by status.
  const statusCounts = { scheduled: 0, done: 0, cancelled: 0 };
  for (const a of appts) {
    if (a.status in statusCounts) statusCounts[a.status] += 1;
  }

  // Calendar: Sunday-first full weeks for the requested month (default: month of today).
  const requested = options.calendarMonth;
  const month = typeof requested === "string" && /^\d{4}-\d{2}-\d{2}$/.test(requested.slice(0, 10))
    ? requested.slice(0, 7)
    : today.slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const offset = weekdayIndex(first);
  const weeks = Math.ceil((offset + daysInMonth) / 7);
  const gridStart = addDays(first, -offset);
  const visitsByDate = new Map();
  for (const a of notCancelled) visitsByDate.set(a.date, (visitsByDate.get(a.date) || 0) + 1);
  const days = [];
  for (let i = 0; i < weeks * 7; i += 1) {
    const date = addDays(gridStart, i);
    days.push({
      date,
      inMonth: date.startsWith(`${month}-`),
      isToday: date === today,
      visitCount: visitsByDate.get(date) || 0,
    });
  }

  // Lists.
  const upcoming = scheduled
    .filter((a) => a.date > today)
    .sort(byDateTime)
    .slice(0, UPCOMING_LIMIT)
    .map(row);
  const todayList = notCancelled
    .filter((a) => a.date === today)
    .sort(byDateTime)
    .map(row);

  // Alerts: remindersFor() output, wording unchanged.
  const alerts = remindersFor(state, today).map((r) => ({
    kind: r.kind,
    id: r.id,
    patientId: r.patientId,
    text: r.text,
  }));

  return {
    kpis,
    visitsOverTime,
    statusCounts,
    calendar: { month, days },
    upcoming,
    today: todayList,
    alerts,
  };
}
