import type { Clock } from '../../shared/clock.js';
import type {
  Event,
  EventDetails,
  EventSearch,
  EventsRepository,
  NewEvent,
} from './events.types.js';

export class EventsService {
  constructor(
    private readonly events: EventsRepository,
    private readonly clock: Clock,
  ) {}

  create(_input: NewEvent): Promise<Event> {
    throw new Error('Not implemented');
  }
  update(_id: string, _input: EventDetails): Promise<Event> {
    throw new Error('Not implemented');
  }
  delete(_id: string): Promise<void> {
    throw new Error('Not implemented');
  }
  listUpcoming(_search: EventSearch = {}): Promise<Event[]> {
    throw new Error('Not implemented');
  }
  addSeats(_id: string, _seats: number): Promise<Event> {
    throw new Error('Not implemented');
  }
}
