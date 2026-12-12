import { useCallback, useState } from 'react';
import { api } from '../api/endpoints';
import type { EventItem, EventSearch } from '../api/types';
import { BookingDialog } from '../components/BookingDialog';
import { EventCard } from '../components/EventCard';
import { SearchFilters } from '../components/SearchFilters';
import { Alert, Button, EmptyState, Notice } from '../components/ui';
import { bookAvailability } from '../lib/rules';
import { useAsync } from '../lib/useAsync';

export function EventsPage() {
  const [search, setSearch] = useState<EventSearch | null>(null);
  const load = useCallback(() => (search ? api.searchEvents(search) : api.listEvents()), [search]);
  const { data: events, error, loading, reload } = useAsync<EventItem[]>(load);
  const [booking, setBooking] = useState<EventItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const now = new Date();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Upcoming events</h1>
        <p className="mt-1 text-slate-600">
          Concerts, conferences, sports and theatre. Book your seats in seconds.
        </p>
      </div>
      <SearchFilters onSearch={setSearch} onClear={() => setSearch(null)} />
      {notice && <Notice>{notice}</Notice>}
      {error && <Alert>{error}</Alert>}
      {loading && !events && <p className="text-slate-500">Loading events…</p>}
      {events && events.length === 0 && (
        <EmptyState title={search ? 'No events match your search.' : 'No upcoming events yet.'}>
          {search ? 'Try fewer filters.' : 'Check back soon.'}
        </EmptyState>
      )}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {events?.map((event) => {
          const availability = bookAvailability(event, now);
          return (
            <EventCard
              key={event.id}
              event={event}
              actions={
                <Button disabled={!availability.canBook} onClick={() => setBooking(event)}>
                  {availability.canBook ? 'Book' : availability.reason}
                </Button>
              }
            />
          );
        })}
      </div>
      {booking && (
        <BookingDialog
          event={booking}
          onClose={() => setBooking(null)}
          onBooked={(result) => {
            setBooking(null);
            setNotice(
              `Booked ${result.tickets} ${result.tickets === 1 ? 'ticket' : 'tickets'} for ${booking.name}.`,
            );
            void reload();
          }}
        />
      )}
    </div>
  );
}
