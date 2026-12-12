import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { App } from '../App';
import { TOKEN_KEY } from '../api/client';
import type { User } from '../api/types';
import { USER_KEY } from '../auth/AuthContext';

/** Renders the whole app at `route`, optionally already logged in as `user`. */
export function renderApp(route: string, user?: User) {
  if (user) {
    localStorage.setItem(TOKEN_KEY, 'test-token');
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }
  return render(
    <MemoryRouter initialEntries={[route]}>
      <App />
    </MemoryRouter>,
  );
}
