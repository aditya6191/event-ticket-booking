import type { Request, Response } from 'express';
import { toSafeNumber } from '../../shared/http/json.js';
import { parseInput } from '../../shared/http/validate.js';
import type { EventsService } from './events.service.js';
import type { Event, EventSearch } from './events.types.js';
import {
  addSeatsSchema,
  createEventSchema,
  parseEventId,
  searchSchema,
  updateEventSchema,
} from './events.validation.js';

/** The event as the API returns it: seats as a JSON number, money as a decimal string. */
export function toEventResponse(event: Event) {
  return {
    id: event.id,
    code: event.code,
    name: event.name,
    venue: event.venue,
    category: event.category,
    startsAt: event.startsAt.toISOString(),
    ticketPrice: event.ticketPrice,
    seatsAvailable: toSafeNumber(event.seatsAvailable),
  };
}

/** Drops filters that weren't given, so optional properties stay absent (exactOptionalPropertyTypes). */
function compact(search: Record<string, unknown>): EventSearch {
  return Object.fromEntries(
    Object.entries(search).filter(([, v]) => v !== undefined),
  );
}

export class EventsController {
  constructor(private readonly events: EventsService) {}

  create = async (req: Request, res: Response) => {
    const input = parseInput(createEventSchema, req.body);
    const event = await this.events.create({
      ...input,
      seatsAvailable: BigInt(input.seatsAvailable),
    });
    res.status(201).json(toEventResponse(event));
  };

  list = async (_req: Request, res: Response) => {
    res.json((await this.events.listUpcoming()).map(toEventResponse));
  };

  search = async (req: Request, res: Response) => {
    const search = compact(parseInput(searchSchema, req.query));
    res.json((await this.events.listUpcoming(search)).map(toEventResponse));
  };

  update = async (req: Request, res: Response) => {
    const id = parseEventId(req.params.id);
    const event = await this.events.update(id, parseInput(updateEventSchema, req.body));
    res.json(toEventResponse(event));
  };

  delete = async (req: Request, res: Response) => {
    await this.events.delete(parseEventId(req.params.id));
    res.status(204).end();
  };

  addSeats = async (req: Request, res: Response) => {
    const id = parseEventId(req.params.id);
    const { seats } = parseInput(addSeatsSchema, req.body);
    res.json(toEventResponse(await this.events.addSeats(id, seats)));
  };
}
