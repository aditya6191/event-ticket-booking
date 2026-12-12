import type { ReactNode } from 'react';
import type { EventItem } from '../api/types';
import { formatDateTime, formatPrice } from '../lib/format';
import { CategoryBadge } from './ui';

/** One event, used on the events page and the admin page with different actions. */
export function EventCard({
  event,
  actions,
  actionsBelow = false,
}: {
  event: EventItem;
  actions: ReactNode;
  /** Admin cards have several actions, so they get their own row under the price. */
  actionsBelow?: boolean;
}) {
  const seats = event.seatsAvailable;
  return (
    <article
      aria-label={event.name}
      className="flex flex-col rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition hover:shadow-md"
    >
      <div className="flex items-center justify-between gap-2">
        <CategoryBadge category={event.category} />
        <span className="font-mono text-xs text-slate-400">{event.code}</span>
      </div>
      <h3 className="mt-3 text-lg font-semibold text-slate-900">{event.name}</h3>
      <dl className="mt-2 mb-4 space-y-1 text-sm text-slate-600">
        <div>
          <dt className="sr-only">When</dt>
          <dd>{formatDateTime(event.startsAt)}</dd>
        </div>
        <div>
          <dt className="sr-only">Where</dt>
          <dd>{event.venue}</dd>
        </div>
      </dl>
      <div className="mt-auto flex items-end justify-between gap-3 border-t border-slate-100 pt-4">
        <div>
          <p className="text-lg font-bold text-slate-900">{formatPrice(event.ticketPrice)}</p>
          <p
            className={`text-xs ${seats === 0 ? 'font-semibold text-rose-600' : seats <= 10 ? 'text-amber-600' : 'text-slate-500'}`}
          >
            {seats === 1 ? '1 seat left' : `${seats.toLocaleString('en-IN')} seats left`}
          </p>
        </div>
        {!actionsBelow && <div className="flex flex-wrap justify-end gap-2">{actions}</div>}
      </div>
      {actionsBelow && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
    </article>
  );
}
