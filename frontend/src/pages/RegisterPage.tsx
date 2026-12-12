import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { Alert, Button, TextField } from '../components/ui';
import { toFormError, type FormError } from '../lib/errors';
import { passwordProblem } from '../lib/rules';
import { AuthCard } from './LoginPage';

export function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState<FormError | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    // The server checks again; this saves a round trip.
    const problem = passwordProblem(form.password);
    if (problem) {
      setError({ message: problem, fields: { password: problem } });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await register(form.name, form.email, form.password);
      void navigate('/');
    } catch (err) {
      setError(toFormError(err));
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Create your account">
      <form onSubmit={(e) => void submit(e)} className="space-y-4" noValidate>
        <TextField
          label="Name"
          autoComplete="name"
          value={form.name}
          onChange={set('name')}
          error={error?.fields.name}
          required
        />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          value={form.email}
          onChange={set('email')}
          error={error?.fields.email}
          required
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          value={form.password}
          onChange={set('password')}
          error={error?.fields.password}
          required
        />
        <p className="text-xs text-slate-500">
          At least 8 characters and at most 72 bytes (accented letters and emoji use 2 to 4).
        </p>
        {error && Object.keys(error.fields).length === 0 && <Alert>{error.message}</Alert>}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-600">
        Already registered?{' '}
        <Link to="/login" className="font-semibold text-indigo-600 hover:text-indigo-500">
          Log in
        </Link>
      </p>
    </AuthCard>
  );
}
