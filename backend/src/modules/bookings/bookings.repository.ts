import type { PrismaClient } from '../../generated/prisma/client.js';
import type { Booking as BookingRow, Event as EventRow } from '../../generated/prisma/client.js';
import { runInTransaction } from '../../shared/db/transaction.js';
import { lockEvent, releaseSeats, reserveSeats } from '../events/index.js';
import type {
  Booking,
  BookingsRepository,
  BookingTransaction,
  BookingWithEvent,
} from './bookings.types.js';

function toBooking(row: BookingRow): Booking {
  return {
    id: row.id,
    userId: row.userId,
    eventId: row.eventId,
    tickets: row.tickets,
    unitPrice: row.unitPrice.toFixed(2),
    totalPrice: row.totalPrice.toFixed(2),
    status: row.status,
    bookedAt: row.bookedAt,
    cancelledAt: row.cancelledAt,
  };
}

function toBookingWithEvent(row: BookingRow & { event: EventRow }): BookingWithEvent {
  const { id, code, name, venue, startsAt } = row.event;
  return { ...toBooking(row), event: { id, code, name, venue, startsAt } };
}

export class PrismaBookingsRepository implements BookingsRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<Booking | null> {
    const row = await this.prisma.booking.findUnique({ where: { id } });
    return row ? toBooking(row) : null;
  }

  async findByUser(userId: string): Promise<BookingWithEvent[]> {
    const rows = await this.prisma.booking.findMany({
      where: { userId },
      include: { event: true },
      orderBy: [{ bookedAt: 'desc' }, { id: 'asc' }],
    });
    return rows.map(toBookingWithEvent);
  }

  inTransaction<T>(work: (tx: BookingTransaction) => Promise<T>): Promise<T> {
    return runInTransaction(this.prisma, (tx) =>
      work({
        // Event locking and seat changes belong to the events module (D16).
        lockEvent: (eventId) => lockEvent(tx, eventId),
        reserveSeats: (eventId, seats) => reserveSeats(tx, eventId, seats),
        releaseSeats: (eventId, seats) => releaseSeats(tx, eventId, seats),
        insert: async (booking) => toBooking(await tx.booking.create({ data: booking })),
        findStatus: async (bookingId) =>
          (await tx.booking.findUnique({ where: { id: bookingId }, select: { status: true } }))
            ?.status ?? null,
        markCancelled: async (bookingId, userId, at) => {
          // The conditions can't fail under the lock; they are a safety net (database design §7.3).
          const { count } = await tx.booking.updateMany({
            where: { id: bookingId, userId, status: 'confirmed' },
            data: { status: 'cancelled', cancelledAt: at },
          });
          if (count !== 1)
            throw new Error(`Cancellation of booking ${bookingId} failed despite the lock.`);
          return toBooking(await tx.booking.findUniqueOrThrow({ where: { id: bookingId } }));
        },
      }),
    );
  }
}
