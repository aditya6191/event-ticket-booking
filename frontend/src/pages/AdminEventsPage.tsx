import { useState, type FormEvent } from 'react';
import { api } from '../api/endpoints';
import type { EventItem } from '../api/types';
import { EventCard } from '../components/EventCard';
import { EventForm, type EventFormValues } from '../components/EventForm';
import { ConfirmDialog, Modal } from '../components/Modal';
import { Alert, Button, EmptyState, Notice, TextField } from '../components/ui';
import { toFormError } from '../lib/errors';
import { useAsync } from '../lib/useAsync';

type Dialog =
  | { kind: 'create' }
  | { kind: 'edit'; event: EventItem }
  | { kind: 'seats'; event: EventItem }
  | { kind: 'delete'; event: EventItem };

export function AdminEventsPage() {
  const { data: events, setData, error, loading, reload } = useAsync<EventItem[]>(api.listEvents);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const replace = (updated: EventItem) =>
    setData((list) => list?.map((e) => (e.id === updated.id ? updated : e)));

  async function save(values: EventFormValues) {
    if (dialog?.kind === 'edit') {
      const { seatsAvailable: _ignored, ...details } = values;
      replace(await api.updateEvent(dialog.event.id, details));
      setMessage({ ok: true, text: `Saved ${details.name}.` });
    } else {
      await api.createEvent({ ...values, seatsAvailable: values.seatsAvailable ?? Number.NaN });
      setMessage({ ok: true, text: `Created ${values.name}.` });
      void reload();
    }
    setDialog(null);
  }

  async function remove(event: EventItem) {
    setDialog(null);
    try {
      await api.deleteEvent(event.id);
      setData((list) => list?.filter((e) => e.id !== event.id));
      setMessage({ ok: true, text: `Deleted ${event.name}.` });
    } catch (err) {
      setMessage({ ok: false, text: toFormError(err).message });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Manage events</h1>
          <p className="mt-1 text-slate-600">
            Create, edit and delete upcoming events, and add seats.
          </p>
        </div>
        <Button onClick={() => setDialog({ kind: 'create' })}>New event</Button>
      </div>
      {message && (message.ok ? <Notice>{message.text}</Notice> : <Alert>{message.text}</Alert>)}
      {error && <Alert>{error}</Alert>}
      {loading && !events && <p className="text-slate-500">Loading events…</p>}
      {events?.length === 0 && <EmptyState title="No upcoming events." />}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {events?.map((event) => (
          <EventCard
            key={event.id}
            event={event}
            actionsBelow
            actions={
              <>
                <Button variant="secondary" onClick={() => setDialog({ kind: 'edit', event })}>
                  Edit
                </Button>
                <Button variant="secondary" onClick={() => setDialog({ kind: 'seats', event })}>
                  Add seats
                </Button>
                <Button variant="danger" onClick={() => setDialog({ kind: 'delete', event })}>
                  Delete
                </Button>
              </>
            }
          />
        ))}
      </div>

      {(dialog?.kind === 'create' || dialog?.kind === 'edit') && (
        <EventForm
          {...(dialog.kind === 'edit' ? { event: dialog.event } : {})}
          onClose={() => setDialog(null)}
          onSave={save}
        />
      )}
      {dialog?.kind === 'seats' && (
        <AddSeatsDialog
          event={dialog.event}
          onClose={() => setDialog(null)}
          onAdded={(updated) => {
            replace(updated);
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title={`Delete ${dialog.event.name}?`}
          message="Events that have any bookings, even cancelled ones, can't be deleted."
          confirmLabel="Yes, delete it"
          onConfirm={() => void remove(dialog.event)}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function AddSeatsDialog({
  event,
  onClose,
  onAdded,
}: {
  event: EventItem;
  onClose: () => void;
  onAdded: (event: EventItem) => void;
}) {
  const [seats, setSeats] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      onAdded(await api.addSeats(event.id, Number(seats)));
    } catch (err) {
      const formError = toFormError(err);
      setError(formError.fields.seats ?? formError.message);
    }
  }

  return (
    <Modal title={`Add seats to ${event.name}`} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
        <TextField
          label="Seats to add"
          type="number"
          min={1}
          value={seats}
          onChange={(e) => setSeats(e.target.value)}
          autoFocus
        />
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end gap-3">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={seats === ''}>
            Add
          </Button>
        </div>
      </form>
    </Modal>
  );
}
