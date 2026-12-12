import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import type { Event as EventRow } from '../../generated/prisma/client.js';
import { isUniqueViolation } from '../../shared/db/prisma-errors.js';
import { runInTransaction, type Tx } from '../../shared/db/transaction.js';
import { ConflictError } from '../../shared/errors/app-errors.js';
import type {
  Category,
  Event,
  EventDetails,
  EventSearch,
  EventsRepository,
  LockedEventOperations,
  NewEvent,
} from './events.types.js';

function toEvent(row: EventRow): Event {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    venue: row.venue,
    category: row.category,
    startsAt: row.startsAt,
    ticketPrice: row.ticketPrice.toFixed(2),
    seatsAvailable: row.seatsAvailable,
  };
}

function codeTaken(code: string): ConflictError {
  return new ConflictError('EVENT_CODE_TAKEN', `An event with code ${code} already exists.`);
}

function isPrismaError(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

interface LockedRow {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: Category;
  starts_at: Date;
  ticket_price: string;
  seats_available: bigint;
}

/**
 * Locks one event row until the transaction ends (D21). Prisma has no FOR UPDATE, so this is the
 * one raw query: a tagged template, so `id` is a bind parameter, never pasted into the SQL.
 */
export async function lockEvent(tx: Tx, id: string): Promise<Event | null> {
  const [row] = await tx.$queryRaw<LockedRow[]>`
    SELECT id, code, name, venue, category::text AS category, starts_at,
           ticket_price::text AS ticket_price, seats_available
    FROM events WHERE id = ${id}::uuid FOR UPDATE`;
  if (!row) return null;
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    venue: row.venue,
    category: row.category,
    startsAt: row.starts_at,
    ticketPrice: row.ticket_price,
    seatsAvailable: row.seats_available,
  };
}

/** Takes seats with a conditional update: a safety net under the lock (D1). */
export async function reserveSeats(tx: Tx, id: string, seats: bigint): Promise<void> {
  const { count } = await tx.event.updateMany({
    where: { id, seatsAvailable: { gte: seats } },
    data: { seatsAvailable: { decrement: seats } },
  });
  if (count !== 1) throw new Error(`Seat reservation failed for event ${id} despite the lock.`);
}

export async function releaseSeats(tx: Tx, id: string, seats: bigint): Promise<void> {
  await tx.event.update({ where: { id }, data: { seatsAvailable: { increment: seats } } });
}

export class PrismaEventsRepository implements EventsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(event: NewEvent): Promise<Event> {
    try {
      return toEvent(await this.prisma.event.create({ data: event }));
    } catch (error) {
      if (isUniqueViolation(error, 'code')) throw codeTaken(event.code);
      throw error;
    }
  }

  async update(id: string, details: EventDetails): Promise<Event | null> {
    try {
      // Only the editable fields are written; seatsAvailable is never touched here (D16).
      return toEvent(await this.prisma.event.update({ where: { id }, data: details }));
    } catch (error) {
      if (isPrismaError(error, 'P2025')) return null;
      if (isUniqueViolation(error, 'code')) throw codeTaken(details.code);
      throw error;
    }
  }

  async delete(id: string): Promise<boolean> {
    try {
      await this.prisma.event.delete({ where: { id } });
      return true;
    } catch (error) {
      if (isPrismaError(error, 'P2025')) return false;
      // bookings_event_id_fkey is ON DELETE RESTRICT, cancelled bookings included (D11).
      if (isPrismaError(error, 'P2003')) {
        throw new ConflictError(
          'EVENT_HAS_BOOKINGS',
          'This event has bookings, so it cannot be deleted.',
        );
      }
      throw error;
    }
  }

  async findByCode(code: string): Promise<Event | null> {
    const row = await this.prisma.event.findUnique({ where: { code } });
    return row ? toEvent(row) : null;
  }

  async findUpcoming(now: Date, search: EventSearch): Promise<Event[]> {
    const rows = await this.prisma.event.findMany({
      where: {
        AND: [
          { startsAt: { gt: now } },
          search.from ? { startsAt: { gte: search.from } } : {},
          search.to ? { startsAt: { lte: search.to } } : {},
          search.name ? { name: { contains: escapeLike(search.name), mode: 'insensitive' } } : {},
          search.venue
            ? { venue: { contains: escapeLike(search.venue), mode: 'insensitive' } }
            : {},
          search.category ? { category: search.category } : {},
          search.minPrice ? { ticketPrice: { gte: search.minPrice } } : {},
          search.maxPrice ? { ticketPrice: { lte: search.maxPrice } } : {},
        ],
      },
      orderBy: [{ startsAt: 'asc' }, { code: 'asc' }],
    });
    return rows.map(toEvent);
  }

  inTransaction<T>(work: (locked: LockedEventOperations) => Promise<T>): Promise<T> {
    return runInTransaction(this.prisma, (tx) =>
      work({
        lock: (id) => lockEvent(tx, id),
        incrementSeats: async (id, seats) =>
          toEvent(
            await tx.event.update({
              where: { id },
              data: { seatsAvailable: { increment: seats } },
            }),
          ),
      }),
    );
  }
}

/**
 * Prisma turns `contains` into ILIKE '%value%' without escaping, so a user's "%" or "_" would act
 * as a wildcard (a search for "%" matched every event). Backslash is PostgreSQL's default LIKE
 * escape character, so it is escaped too, all in one pass.
 */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
