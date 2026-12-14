/**
 * Real-Time Clock & Scheduled Interview Window Utilities.
 * Synchronizes both Candidate and Interviewer laptops with the authoritative
 * server clock and enforces access strictly within [scheduled_start, scheduled_end].
 */

let serverOffsetMs = 0;

export function setServerClockOffset(serverEpochMs) {
  if (typeof serverEpochMs === 'number' && !Number.isNaN(serverEpochMs)) {
    serverOffsetMs = serverEpochMs - Date.now();
  }
}

export function getSyncedNowMs() {
  return Date.now() + serverOffsetMs;
}

export function getSyncedNowDate() {
  return new Date(getSyncedNowMs());
}

/**
 * Formats a Date into local YYYY-MM-DDTHH:mm for <input type="datetime-local">
 */
export function toLocalDateTimeInputValue(date = getSyncedNowDate()) {
  const pad = (n) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

export function formatClockTime(ms = getSyncedNowMs(), use24h = false) {
  return new Date(ms).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: !use24h,
  });
}

export function formatClockDate(ms = getSyncedNowMs()) {
  return new Date(ms).toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatCountdown(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

/**
 * Parse an ISO timestamp as UTC when timezone designator is omitted (e.g., SQLite naive datetimes).
 */
export function parseTimestampMs(isoOrDate) {
  if (!isoOrDate) return NaN;
  if (isoOrDate instanceof Date) return isoOrDate.getTime();
  const str = String(isoOrDate).trim();
  // If ISO datetime has no trailing Z or +/-HH:MM offset, treat as UTC
  const hasTz = /([zZ]|[+-]\d{2}:?\d{2})$/.test(str);
  const normalized = hasTz ? str : `${str}Z`;
  return new Date(normalized).getTime();
}

export function formatTimeRange(startIso, durationMinutes = 45) {
  if (!startIso) return 'Not scheduled';
  const startMs = parseTimestampMs(startIso);
  if (Number.isNaN(startMs)) return 'Invalid time';
  const start = new Date(startMs);
  const end = new Date(startMs + (Number(durationMinutes) || 45) * 60 * 1000);
  const datePart = start.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  const startTime = start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
  const endTime = end.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
  return `${datePart} • ${startTime} – ${endTime}`;
}

export function getInterviewWindowStatus(interview, nowMs = getSyncedNowMs()) {
  const startMs = parseTimestampMs(interview?.scheduled_start);
  const durationMin = Number(interview?.duration_minutes) || 45;
  const endMs = startMs + durationMin * 60 * 1000;

  if (!interview || Number.isNaN(startMs)) {
    return {
      phase: 'invalid',
      canJoin: false,
      startMs: 0,
      endMs: 0,
      msUntilStart: 0,
      msRemaining: 0,
      label: 'Invalid Schedule',
    };
  }

  if (interview.status === 'cancelled') {
    return {
      phase: 'cancelled',
      canJoin: false,
      startMs,
      endMs,
      msUntilStart: 0,
      msRemaining: 0,
      label: 'Cancelled',
    };
  }

  if (interview.status === 'completed') {
    return {
      phase: 'completed',
      canJoin: false,
      startMs,
      endMs,
      msUntilStart: 0,
      msRemaining: 0,
      label: 'Completed',
    };
  }

  if (nowMs < startMs) {
    const msUntilStart = startMs - nowMs;
    return {
      phase: 'upcoming',
      canJoin: false,
      startMs,
      endMs,
      msUntilStart,
      msRemaining: durationMin * 60 * 1000,
      label: `Opens in ${formatCountdown(msUntilStart)}`,
    };
  }

  if (nowMs <= endMs) {
    const msRemaining = endMs - nowMs;
    return {
      phase: 'active',
      canJoin: true,
      startMs,
      endMs,
      msUntilStart: 0,
      msRemaining,
      label: `Live • ${formatCountdown(msRemaining)} left`,
    };
  }

  return {
    phase: 'expired',
    canJoin: false,
    startMs,
    endMs,
    msUntilStart: 0,
    msRemaining: 0,
    label: 'Time Window Ended',
  };
}
