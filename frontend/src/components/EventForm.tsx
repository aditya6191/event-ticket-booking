import { useState, type FormEvent } from 'react';
import { CATEGORIES, type Category, type EventInput, type EventItem } from '../api/types';
import { toFormError, type FormError } from '../lib/errors';
import { capitalise, isoToLocalInput, localInputToIso } from '../lib/format';
import { Modal } from './Modal';
import { Alert, Button, SelectField, TextField } from './ui';

export type EventFormValues = EventInput & { seatsAvailable?: number };

/**
 * Create or edit an event. Editing never shows seats: seats change only through Add seats,
 * bookings and cancellations (D16).
 */
export function EventForm({
  event,
  onClose,
  onSave,
}: {
  event?: EventItem;
  onClose: () => void;
  onSave: (values: EventFormValues) => Promise<void>;
}) {
  const [form, setForm] = useState({
    code: event?.code ?? '',
    name: event?.name ?? '',
    venue: event?.venue ?? '',
    category: event?.category ?? '',
    startsAt: event ? isoToLocalInput(event.startsAt) : '',
    ticketPrice: event?.ticketPrice ?? '',
    seatsAvailable: '',
  });
  const [error, setError] = useState<FormError | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  const fieldError = (key: string) => error?.fields[key];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const values: EventFormValues = {
      code: form.code,
      name: form.name,
      venue: form.venue,
      category: form.category as Category,
      startsAt: localInputToIso(form.startsAt),
      ticketPrice: form.ticketPrice.trim(),
    };
    if (!event)
      values.seatsAvailable = form.seatsAvailable === '' ? Number.NaN : Number(form.seatsAvailable);
    try {
      await onSave(values);
    } catch (err) {
      setError(toFormError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={event ? `Edit ${event.name}` : 'New event'} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="grid gap-4 sm:grid-cols-2" noValidate>
        <TextField
          label="Code"
          id="event-code"
          value={form.code}
          onChange={set('code')}
          error={fieldError('code')}
          placeholder="CONF-26"
          required
        />
        <SelectField
          label="Category"
          id="event-category"
          value={form.category}
          onChange={set('category')}
          error={fieldError('category')}
          required
        >
          <option value="" disabled>
            Choose…
          </option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {capitalise(c)}
            </option>
          ))}
        </SelectField>
        <div className="sm:col-span-2">
          <TextField
            label="Name"
            id="event-name"
            value={form.name}
            onChange={set('name')}
            error={fieldError('name')}
            required
          />
        </div>
        <div className="sm:col-span-2">
          <TextField
            label="Venue"
            id="event-venue"
            value={form.venue}
            onChange={set('venue')}
            error={fieldError('venue')}
            required
          />
        </div>
        <TextField
          label="Starts at"
          id="event-starts"
          type="datetime-local"
          value={form.startsAt}
          onChange={set('startsAt')}
          error={fieldError('startsAt')}
          required
        />
        <TextField
          label="Ticket price (₹)"
          id="event-price"
          inputMode="decimal"
          value={form.ticketPrice}
          onChange={set('ticketPrice')}
          error={fieldError('ticketPrice')}
          placeholder="1500.00"
          required
        />
        {!event && (
          <TextField
            label="Seats"
            id="event-seats"
            type="number"
            min={0}
            value={form.seatsAvailable}
            onChange={set('seatsAvailable')}
            error={fieldError('seatsAvailable')}
            required
          />
        )}
        {error && (
          <div className="sm:col-span-2">
            <Alert>{error.message}</Alert>
          </div>
        )}
        <div className="flex justify-end gap-3 sm:col-span-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save event'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
