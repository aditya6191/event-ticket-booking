import type { Clock } from '../../shared/clock.js';
import { BusinessRuleError, NotFoundError } from '../../shared/errors/app-errors.js';
import type {
  Event,
  EventDetails,
  EventSearch,
  EventsRepository,
  NewEvent,
} from './events.types.js';

/** Stored seats must stay exact as JSON numbers (D28). */
const MAX_SEATS = BigInt(Number.MAX_SAFE_INTEGER);

/** Event codes are compared and stored trimmed and uppercased (D22). */
export function normaliseCode(code: string): string {
  return code.trim().toUpperCase();
}

export function eventNotFound(): NotFoundError {
  return new NotFoundError('Event not found.', 'EVENT_NOT_FOUND');
}

export class EventsService {
  constructor(
    private readonly events: EventsRepository,
    private readonly clock: Clock,
  ) {}

  async create(input: NewEvent): Promise<Event> {
    const details = this.checkDetails(input);
    return this.events.create({ ...details, seatsAvailable: input.seatsAvailable });
  }

  async update(id: string, input: EventDetails): Promise<Event> {
    const updated = await this.events.update(id, this.checkDetails(input));
    if (!updated) throw eventNotFound();
    return updated;
  }

  async delete(id: string): Promise<void> {
    // Events with bookings, even cancelled ones, are protected by the RESTRICT foreign key (D11).
    if (!(await this.events.delete(id))) throw eventNotFound();
  }

  listUpcoming(search: EventSearch = {}): Promise<Event[]> {
    return this.events.findUpcoming(this.clock(), search);
  }

  /** Lock, then read the clock, then validate, then write (D21, database design §7.4). */
  addSeats(id: string, seats: number): Promise<Event> {
    return this.events.inTransaction(async (locked) => {
      const event = await locked.lock(id);
      if (!event) throw eventNotFound();
      if (this.clock() >= event.startsAt) {
        throw new BusinessRuleError(
          'EVENT_STARTED',
          'Seats cannot be added to an event that has started.',
        );
      }
      if (event.seatsAvailable + BigInt(seats) > MAX_SEATS) {
        throw new BusinessRuleError(
          'SEAT_LIMIT_EXCEEDED',
          'This would exceed the maximum number of seats.',
        );
      }
      return locked.incrementSeats(id, BigInt(seats));
    });
  }

  /** Rules shared by create and update. Duplicate codes are caught by the unique index. */
  private checkDetails(input: EventDetails): EventDetails {
    if (input.startsAt <= this.clock()) {
      throw new BusinessRuleError('EVENT_IN_PAST', 'The event must start in the future.');
    }
    return { ...input, code: normaliseCode(input.code) };
  }
}
