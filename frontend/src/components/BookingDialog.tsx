import { useState, type FormEvent } from 'react';
import { api } from '../api/endpoints';
import type { Booking, EventItem } from '../api/types';
import { toFormError } from '../lib/errors';
import { formatDateTime, formatPrice } from '../lib/format';
import { ticketCountProblem } from '../lib/rules';
import { Modal } from './Modal';
import { Alert, Button, TextField } from './ui';

/** Lets the user choose a ticket count and book (the brief's Book button). */
export function BookingDialog({
  event,
  onClose,
  onBooked,
}: {
  event: EventItem;
  onClose: () => void;
  onBooked: (booking: Booking) => void;
}) {
  const [tickets, setTickets] = useState('1');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const problem = ticketCountProblem(tickets, event.seatsAvailable);
  const total = problem ? null : (Number(event.ticketPrice) * Number(tickets)).toFixed(2);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (problem) return;
    setSubmitting(true);
    setError(null);
    try {
      onBooked(await api.book(event.id, Number(tickets)));
    } catch (err) {
      setError(toFormError(err).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal title={`Book ${event.name}`} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
        <p className="text-sm text-slate-600">
          {formatDateTime(event.startsAt)} · {event.venue} · {formatPrice(event.ticketPrice)} per
          ticket
        </p>
        <TextField
          label="Tickets"
          type="number"
          inputMode="numeric"
          min={1}
          max={event.seatsAvailable}
          value={tickets}
          onChange={(e) => setTickets(e.target.value)}
          error={tickets === '' ? undefined : (problem ?? undefined)}
          autoFocus
        />
        {total && (
          <p className="text-base font-semibold text-slate-900">Total: {formatPrice(total)}</p>
        )}
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
          <Button type="submit" disabled={problem !== null || submitting}>
            {submitting ? 'Booking…' : 'Confirm booking'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
