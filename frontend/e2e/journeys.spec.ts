import { expect, test, type Page } from '@playwright/test';

async function register(page: Page, name: string) {
  const email = `${name.toLowerCase()}-${Date.now()}@e2e.test`;
  await page.goto('/register');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('password123');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Upcoming events' })).toBeVisible();
  return email;
}

test('register, log out and log back in', async ({ page }) => {
  const email = await register(page, 'Asha');
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();

  await page.getByLabel('Email').fill(email.toUpperCase());
  await page.getByLabel('Password').fill('password123');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('Hi, Asha')).toBeVisible();
});

test('browse, search and book tickets', async ({ page }) => {
  await register(page, 'Ravi');
  await expect(
    page.getByRole('article', { name: 'Cricket Final' }).getByRole('button', { name: 'Sold out' }),
  ).toBeDisabled();

  await page.getByLabel('Venue').fill('mumbai');
  await page.getByLabel('Category').selectOption('concert');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByRole('article')).toHaveCount(1);

  const rock = page.getByRole('article', { name: 'Rock Night' });
  await rock.getByRole('button', { name: 'Book' }).click();
  await page.getByLabel('Tickets').fill('3');
  await expect(page.getByText('Total: ₹1,500.00')).toBeVisible();
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByRole('status')).toHaveText('Booked 3 tickets for Rock Night.');
  await expect(rock.getByText('47 seats left')).toBeVisible();
});

test('view and cancel a booking', async ({ page }) => {
  await register(page, 'Meera');
  await page
    .getByRole('article', { name: 'Jazz Evening' })
    .getByRole('button', { name: 'Book' })
    .click();
  await page.getByLabel('Tickets').fill('2');
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByRole('status')).toBeVisible();

  await page.getByRole('link', { name: 'My bookings' }).click();
  const booking = page.getByRole('article', { name: 'Jazz Evening booking' });
  await expect(booking.getByText('₹2,400.00')).toBeVisible();
  await booking.getByRole('button', { name: 'Cancel booking' }).click();
  await page.getByRole('button', { name: 'Yes, cancel it' }).click();
  await expect(booking.getByText('Cancelled')).toBeVisible();
  await expect(booking.getByRole('button', { name: 'Cancel booking' })).toHaveCount(0);
});

test('admin creates an event and adds seats', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('admin@e2e.test');
  await page.getByLabel('Password').fill('admin-password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('link', { name: 'Manage events' }).click();

  await page.getByRole('button', { name: 'New event' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Code').fill('e2e-theatre');
  await form.getByLabel('Name').fill('Hamlet');
  await form.getByLabel('Venue').fill('Prithvi Theatre');
  await form.getByLabel('Category').selectOption('theatre');
  await form.getByLabel('Starts at').fill('2099-06-01T18:30');
  await form.getByLabel('Ticket price (₹)').fill('650');
  await form.getByLabel('Seats').fill('10');
  await form.getByRole('button', { name: 'Save event' }).click();

  const hamlet = page.getByRole('article', { name: 'Hamlet' });
  await expect(hamlet.getByText('E2E-THEATRE')).toBeVisible();
  await hamlet.getByRole('button', { name: 'Add seats' }).click();
  await page.getByLabel('Seats to add').fill('15');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(hamlet.getByText('25 seats left')).toBeVisible();
});

test('regular users cannot reach the admin screen', async ({ page }) => {
  await register(page, 'Kiran');
  await expect(page.getByRole('link', { name: 'Manage events' })).toHaveCount(0);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Upcoming events' })).toBeVisible();
});
