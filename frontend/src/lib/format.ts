const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const dateTime = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/** "1500.00" → "₹1,500.00". Money arrives as a decimal string (D13); display only. */
export function formatPrice(amount: string): string {
  return rupees.format(Number(amount));
}

export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The browser's UTC offset for a given moment, e.g. "+05:30". */
function offsetOf(date: Date): string {
  const minutes = -date.getTimezoneOffset();
  const sign = minutes >= 0 ? '+' : '-';
  const abs = Math.abs(minutes);
  return `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/**
 * A `datetime-local` value ("2031-03-01T18:30") as ISO 8601 with the browser's offset, which the
 * API requires (IT-12). Empty input stays empty.
 */
export function localInputToIso(value: string): string {
  if (!value) return '';
  const date = new Date(value);
  return `${value.length === 16 ? `${value}:00` : value}${offsetOf(date)}`;
}

/** A date input ("2031-03-01") as the start or end of that local day, with the offset. */
export function localDateToIso(value: string, edge: 'start' | 'end'): string {
  if (!value) return '';
  return localInputToIso(`${value}T${edge === 'start' ? '00:00:00' : '23:59:59'}`);
}

/** An ISO instant as a `datetime-local` value in the browser's time zone. */
export function isoToLocalInput(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
