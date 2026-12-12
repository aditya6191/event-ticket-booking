import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, TOKEN_KEY } from './api/client';
import { api } from './api/endpoints';
import { adminUser, makeBooking, makeEvent, past, regularUser } from './test/fixtures';
import { renderApp } from './test/render';

beforeEach(() => {
  vi.spyOn(api, 'listEvents').mockResolvedValue([]);
  vi.spyOn(api, 'myBookings').mockResolvedValue([]);
});
afterEach(() => vi.restoreAllMocks());

describe('auth pages', () => {
  it('F10: logs in, stores the token and shows the events', async () => {
    vi.spyOn(api, 'login').mockResolvedValue({ token: 'jwt', user: regularUser });
    renderApp('/login');

    await userEvent.type(screen.getByLabelText('Email'), 'alice@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'correct horse');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));

    expect(api.login).toHaveBeenCalledWith({
      email: 'alice@example.com',
      password: 'correct horse',
    });
    expect(await screen.findByRole('heading', { name: 'Upcoming events' })).toBeInTheDocument();
    expect(localStorage.getItem(TOKEN_KEY)).toBe('jwt');
  });

  it('F11: shows the API’s message when login fails', async () => {
    vi.spyOn(api, 'login').mockRejectedValue(
      new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.'),
    );
    renderApp('/login');

    await userEvent.type(screen.getByLabelText('Email'), 'alice@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong password');
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.');
  });

  it('F12: shows field errors from registration next to their inputs', async () => {
    vi.spyOn(api, 'register').mockRejectedValue(
      new ApiError(400, 'VALIDATION_ERROR', 'The request is invalid.', [
        { field: 'password', message: 'Password must be at least 8 characters.' },
      ]),
    );
    renderApp('/register');

    await userEvent.type(screen.getByLabelText('Name'), 'Alice');
    await userEvent.type(screen.getByLabelText('Email'), 'alice@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'short');
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Password must be at least 8 characters.')).toBeInTheDocument();
  });

  it('F23: refuses a password over 72 bytes before calling the API', async () => {
    vi.spyOn(api, 'register');
    renderApp('/register');

    await userEvent.type(screen.getByLabelText('Name'), 'Alice');
    await userEvent.type(screen.getByLabelText('Email'), 'alice@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'é'.repeat(37));
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText(/Password is too long/)).toBeInTheDocument();
    expect(api.register).not.toHaveBeenCalled();
  });

  it('sends a logged-out visitor to the login page', async () => {
    renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });
});

describe('events page', () => {
  it('F13: shows each event, with Book disabled when sold out or started', async () => {
    vi.spyOn(api, 'listEvents').mockResolvedValue([
      makeEvent({
        id: 'e1',
        name: 'Tech Conference',
        venue: 'Bengaluru',
        ticketPrice: '1500.00',
        seatsAvailable: 5,
      }),
      makeEvent({ id: 'e2', name: 'Sold Out Gig', seatsAvailable: 0 }),
      makeEvent({ id: 'e3', name: 'Started Match', startsAt: past() }),
    ]);
    renderApp('/', regularUser);

    const open = await screen.findByRole('article', { name: 'Tech Conference' });
    expect(within(open).getByText('Bengaluru')).toBeInTheDocument();
    expect(within(open).getByText('₹1,500.00')).toBeInTheDocument();
    expect(within(open).getByText('5 seats left')).toBeInTheDocument();
    expect(within(open).getByRole('button', { name: 'Book' })).toBeEnabled();
    expect(
      within(screen.getByRole('article', { name: 'Sold Out Gig' })).getByRole('button', {
        name: 'Sold out',
      }),
    ).toBeDisabled();
    expect(
      within(screen.getByRole('article', { name: 'Started Match' })).getByRole('button', {
        name: 'Started',
      }),
    ).toBeDisabled();
  });

  it('F14: searches with only the filled-in filters', async () => {
    const search = vi
      .spyOn(api, 'searchEvents')
      .mockResolvedValue([makeEvent({ name: 'Rock Night' })]);
    renderApp('/', regularUser);

    await userEvent.type(await screen.findByLabelText('Name'), 'rock');
    await userEvent.selectOptions(screen.getByLabelText('Category'), 'concert');
    await userEvent.type(screen.getByLabelText('Max price'), '1000');
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));

    expect(search).toHaveBeenCalledWith({ name: 'rock', category: 'concert', maxPrice: '1000' });
    expect(await screen.findByRole('article', { name: 'Rock Night' })).toBeInTheDocument();
  });

  it('F15: books tickets from the dialog and refreshes the list', async () => {
    vi.spyOn(api, 'listEvents').mockResolvedValue([makeEvent()]);
    const book = vi.spyOn(api, 'book').mockResolvedValue(makeBooking());
    renderApp('/', regularUser);

    await userEvent.click(await screen.findByRole('button', { name: 'Book' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.clear(within(dialog).getByLabelText('Tickets'));
    await userEvent.type(within(dialog).getByLabelText('Tickets'), '2');
    expect(within(dialog).getByText('Total: ₹3,000.00')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm booking' }));

    expect(book).toHaveBeenCalledWith('e1', 2);
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Booked 2 tickets for Tech Conference.',
    );
    await waitFor(() => expect(api.listEvents).toHaveBeenCalledTimes(2));
  });

  it('F6, F16: validates the count locally and shows API errors in the dialog', async () => {
    vi.spyOn(api, 'listEvents').mockResolvedValue([makeEvent({ seatsAvailable: 5 })]);
    const book = vi
      .spyOn(api, 'book')
      .mockRejectedValue(new ApiError(422, 'NOT_ENOUGH_SEATS', 'Only 1 seats are left.'));
    renderApp('/', regularUser);

    await userEvent.click(await screen.findByRole('button', { name: 'Book' }));
    const dialog = screen.getByRole('dialog');
    const input = within(dialog).getByLabelText('Tickets');
    await userEvent.clear(input);
    await userEvent.type(input, '6');
    expect(within(dialog).getByText('Only 5 seats are left.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Confirm booking' })).toBeDisabled();

    await userEvent.clear(input);
    await userEvent.type(input, '2');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm booking' }));

    expect(book).toHaveBeenCalledOnce();
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Only 1 seats are left.');
  });
});

describe('my bookings page', () => {
  it('F17: lists bookings with Cancel only where allowed', async () => {
    vi.spyOn(api, 'myBookings').mockResolvedValue([
      makeBooking({ id: 'b1', tickets: 2, totalPrice: '3000.00' }),
      makeBooking({ id: 'b2', status: 'cancelled', cancelledAt: past() }),
      makeBooking({
        id: 'b3',
        event: { ...makeBooking().event, name: 'Past Show', startsAt: past() },
      }),
    ]);
    renderApp('/bookings', regularUser);

    const rows = await screen.findAllByRole('article');
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getByText('₹3,000.00')).toBeInTheDocument();
    expect(within(rows[0]!).getByRole('button', { name: 'Cancel booking' })).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Cancelled')).toBeInTheDocument();
    expect(
      within(rows[1]!).queryByRole('button', { name: 'Cancel booking' }),
    ).not.toBeInTheDocument();
    expect(
      within(rows[2]!).queryByRole('button', { name: 'Cancel booking' }),
    ).not.toBeInTheDocument();
  });

  it('F18: cancels after confirmation and shows the new status', async () => {
    vi.spyOn(api, 'myBookings').mockResolvedValue([makeBooking()]);
    const cancel = vi
      .spyOn(api, 'cancelBooking')
      .mockResolvedValue(
        makeBooking({ status: 'cancelled', cancelledAt: new Date().toISOString() }),
      );
    renderApp('/bookings', regularUser);

    await userEvent.click(await screen.findByRole('button', { name: 'Cancel booking' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Yes, cancel it' }),
    );

    expect(cancel).toHaveBeenCalledWith('b1');
    expect(await screen.findByText('Cancelled')).toBeInTheDocument();
  });
});

describe('admin', () => {
  it('F19: shows Manage events only to admins', async () => {
    renderApp('/', regularUser);
    await screen.findByRole('heading', { name: 'Upcoming events' });
    expect(screen.queryByRole('link', { name: 'Manage events' })).not.toBeInTheDocument();
  });

  it('F19: keeps regular users out of the admin page', async () => {
    renderApp('/admin', regularUser);
    expect(await screen.findByRole('heading', { name: 'Upcoming events' })).toBeInTheDocument();
  });

  it('F20: creates an event with the local time zone offset and shows field errors', async () => {
    renderApp('/admin', adminUser);
    const create = vi
      .spyOn(api, 'createEvent')
      .mockRejectedValueOnce(
        new ApiError(409, 'EVENT_CODE_TAKEN', 'An event with code ROCK-1 already exists.'),
      )
      .mockResolvedValueOnce(makeEvent({ code: 'ROCK-1' }));

    await userEvent.click(await screen.findByRole('link', { name: 'Manage events' }));
    await userEvent.click(await screen.findByRole('button', { name: 'New event' }));
    const form = screen.getByRole('dialog');
    await userEvent.type(within(form).getByLabelText('Code'), 'rock-1');
    await userEvent.type(within(form).getByLabelText('Name'), 'Rock Night');
    await userEvent.type(within(form).getByLabelText('Venue'), 'Mumbai');
    await userEvent.selectOptions(within(form).getByLabelText('Category'), 'concert');
    await userEvent.type(within(form).getByLabelText('Starts at'), '2031-03-01T18:30');
    await userEvent.type(within(form).getByLabelText('Ticket price (₹)'), '499.50');
    await userEvent.type(within(form).getByLabelText('Seats'), '100');
    await userEvent.click(within(form).getByRole('button', { name: 'Save event' }));

    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'An event with code ROCK-1 already exists.',
    );
    const sent = create.mock.calls[0]![0];
    expect(sent).toMatchObject({
      code: 'rock-1',
      name: 'Rock Night',
      category: 'concert',
      ticketPrice: '499.50',
      seatsAvailable: 100,
    });
    expect(new Date(sent.startsAt).getTime()).toBe(new Date(2031, 2, 1, 18, 30).getTime());
    expect(sent.startsAt).toMatch(/[+-]\d\d:\d\d$/);

    await userEvent.click(within(form).getByRole('button', { name: 'Save event' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('F21: adds seats and reports a blocked delete', async () => {
    vi.spyOn(api, 'listEvents').mockResolvedValue([makeEvent({ seatsAvailable: 5 })]);
    const addSeats = vi.spyOn(api, 'addSeats').mockResolvedValue(makeEvent({ seatsAvailable: 55 }));
    vi.spyOn(api, 'deleteEvent').mockRejectedValue(
      new ApiError(409, 'EVENT_HAS_BOOKINGS', 'This event has bookings, so it cannot be deleted.'),
    );
    renderApp('/admin', adminUser);

    const row = await screen.findByRole('article', { name: 'Tech Conference' });
    await userEvent.click(within(row).getByRole('button', { name: 'Add seats' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Seats to add'), '50');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(addSeats).toHaveBeenCalledWith('e1', 50);
    expect(await within(row).findByText('55 seats left')).toBeInTheDocument();

    await userEvent.click(within(row).getByRole('button', { name: 'Delete' }));
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Yes, delete it' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This event has bookings, so it cannot be deleted.',
    );
  });
});
