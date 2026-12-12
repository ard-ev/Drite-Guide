// Limits and clean-up for what people type into trips. The database checks
// the same limits (migration 20261212190000_trip_input_limits.sql), so a
// changed app cannot store more.

export const TRIP_TITLE_MAX_LENGTH = 80;
export const TRIP_DESCRIPTION_MAX_LENGTH = 500;
export const TRIP_SHARED_NOTE_MAX_LENGTH = 2000;
export const TRIP_PLACE_NOTE_MAX_LENGTH = 500;

// Control characters (except tab and line breaks), zero-width and text
// direction override characters, and the angle brackets of HTML / script
// tags. Notes are always shown as plain text, so nothing is lost for real
// notes, and no markup or hidden characters reach other trip members.
const UNSAFE_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F​-‏‪-‮⁦-⁩﻿<>]/g;

export function cleanTripText(value, maxLength) {
  const text = String(value ?? '').replace(UNSAFE_CHARACTERS, '');
  return maxLength ? text.slice(0, maxLength) : text;
}

// Date field: only digits; the dots are added while typing (DD.MM.YYYY).
export function maskDateInput(value) {
  const digits = String(value ?? '').replace(/\D/g, '').slice(0, 8);

  if (digits.length > 4) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4)}`;
  }
  if (digits.length > 2) {
    return `${digits.slice(0, 2)}.${digits.slice(2)}`;
  }
  return digits;
}

// Time field: only digits; the colon is added while typing (HH:mm).
export function maskTimeInput(value) {
  const digits = String(value ?? '').replace(/\D/g, '').slice(0, 4);

  if (digits.length > 2) {
    return `${digits.slice(0, 2)}:${digits.slice(2)}`;
  }
  return digits;
}
