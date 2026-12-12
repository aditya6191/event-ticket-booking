import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api/endpoints';
import type { Booking } from '../api/types';
import { ConfirmDialog } from '../components/Modal';
import { Alert, Button, EmptyState } from '../components/ui';
import { toFormError } from '../lib/errors';
import { formatDateTime, formatPrice } from '../lib/format';
import { canCancel } from '../lib/rules';
import { useAsync } from '../lib/useAsync';

export function MyBookingsPage() {
  const { data: bookings, setData, error, loading } = useAsync<Booking[]>(api.myBookings);
  const [confirming, setConfirming] = useState<Booking | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const now = new Date();

  async function cancel(booking: Booking) {
    setConfirming(null);
    setActionError(null);
    try {
      const updated = await api.cancelBooking(booking.id);
      setData((list) => list?.map((b) => (b.id === updated.id ? updated : b)));
    } catch (err) {
      setActionError(toFormError(err).message);
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">My bookings</h1>
      {(error ?? actionError) && <Alert>{error ?? actionError}</Alert>}
      {loading && !bookings && <p className="text-slate-500">Loading your bookings…</p>}
      {bookings?.length === 0 && (
        <EmptyState title="You haven't booked anything yet.">
          <Link to="/" className="font-semibold text-indigo-600">
            Browse upcoming events
          </Link>
        </EmptyState>
      )}
      <div className="space-y-3">
        {bookings?.map((booking) => {
          const cancelled = booking.status === 'cancelled';
          return (
            <article
              key={booking.id}
              aria-label={`${booking.event.name} booking`}
              className={`flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:flex-row sm:items-center sm:justify-between ${cancelled ? 'opacity-70' : ''}`}
            >
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-semibold text-slate-900">{booking.event.name}</h2>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${cancelled ? 'bg-slate-100 text-slate-600' : 'bg-emerald-100 text-emerald-700'}`}
                  >
                    {cancelled ? 'Cancelled' : 'Confirmed'}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  {formatDateTime(booking.event.startsAt)} · {booking.event.venue}
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  {booking.tickets} × {formatPrice(booking.unitPrice)} · booked{' '}
                  {formatDateTime(booking.bookedAt)}
                </p>
              </div>
              <div className="flex items-center gap-4">
                <p className="text-lg font-bold text-slate-900">
                  {formatPrice(booking.totalPrice)}
                </p>
                {canCancel(booking, now) && (
                  <Button variant="danger" onClick={() => setConfirming(booking)}>
                    Cancel booking
                  </Button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {confirming && (
        <ConfirmDialog
          title="Cancel this booking?"
          message={`Your ${confirming.tickets} ticket(s) for ${confirming.event.name} will be released.`}
          confirmLabel="Yes, cancel it"
          onConfirm={() => void cancel(confirming)}
          onClose={() => setConfirming(null)}
        />
      )}
    </div>
  );
}
