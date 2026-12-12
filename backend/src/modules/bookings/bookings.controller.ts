import type { Request, Response } from 'express';
import { caller } from '../../shared/http/auth-middleware.js';
import { parseInput } from '../../shared/http/validate.js';
import { parseEventId } from '../events/index.js';
import type { BookingsService } from './bookings.service.js';
import type { BookingWithEvent } from './bookings.types.js';
import { bookSchema, parseBookingId } from './bookings.validation.js';

export function toBookingResponse(booking: BookingWithEvent) {
  return {
    id: booking.id,
    eventId: booking.eventId,
    tickets: booking.tickets,
    unitPrice: booking.unitPrice,
    totalPrice: booking.totalPrice,
    status: booking.status,
    bookedAt: booking.bookedAt.toISOString(),
    cancelledAt: booking.cancelledAt?.toISOString() ?? null,
    event: { ...booking.event, startsAt: booking.event.startsAt.toISOString() },
  };
}

export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  book = async (req: Request, res: Response) => {
    const eventId = parseEventId(req.params.id);
    const { tickets } = parseInput(bookSchema, req.body);
    const booking = await this.bookings.book(caller(req).userId, eventId, tickets);
    res.status(201).json(toBookingResponse(booking));
  };

  mine = async (req: Request, res: Response) => {
    res.json((await this.bookings.listForUser(caller(req).userId)).map(toBookingResponse));
  };

  cancel = async (req: Request, res: Response) => {
    // Ownership is a business rule, so the service checks it, not middleware (architecture §9.1).
    const booking = await this.bookings.cancel(caller(req).userId, parseBookingId(req.params.id));
    res.json(toBookingResponse(booking));
  };
}
