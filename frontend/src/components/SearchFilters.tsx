import { useState, type FormEvent } from 'react';
import { CATEGORIES, type EventSearch } from '../api/types';
import { capitalise, localDateToIso } from '../lib/format';
import { Button, SelectField, TextField } from './ui';

const empty = { name: '', venue: '', category: '', from: '', to: '', minPrice: '', maxPrice: '' };

/** The five search filters from the brief. Only filled-in filters are sent. */
export function SearchFilters({
  onSearch,
  onClear,
}: {
  onSearch: (search: EventSearch) => void;
  onClear: () => void;
}) {
  const [form, setForm] = useState(empty);
  const set = (key: keyof typeof empty) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    const search: Record<string, string> = {
      name: form.name.trim(),
      venue: form.venue.trim(),
      category: form.category,
      from: localDateToIso(form.from, 'start'),
      to: localDateToIso(form.to, 'end'),
      minPrice: form.minPrice.trim(),
      maxPrice: form.maxPrice.trim(),
    };
    onSearch(Object.fromEntries(Object.entries(search).filter(([, v]) => v !== '')));
  }

  function clear() {
    setForm(empty);
    onClear();
  }

  return (
    <form
      role="search"
      onSubmit={submit}
      className="grid gap-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:grid-cols-2 lg:grid-cols-4"
    >
      <TextField
        label="Name"
        id="search-name"
        value={form.name}
        onChange={set('name')}
        placeholder="e.g. Jazz"
      />
      <TextField
        label="Venue"
        id="search-venue"
        value={form.venue}
        onChange={set('venue')}
        placeholder="e.g. Mumbai"
      />
      <SelectField
        label="Category"
        id="search-category"
        value={form.category}
        onChange={set('category')}
      >
        <option value="">All categories</option>
        {CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {capitalise(c)}
          </option>
        ))}
      </SelectField>
      <div className="grid grid-cols-2 gap-2">
        <TextField
          label="From"
          id="search-from"
          type="date"
          value={form.from}
          onChange={set('from')}
        />
        <TextField label="To" id="search-to" type="date" value={form.to} onChange={set('to')} />
      </div>
      <TextField
        label="Min price"
        id="search-min"
        inputMode="decimal"
        value={form.minPrice}
        onChange={set('minPrice')}
        placeholder="₹"
      />
      <TextField
        label="Max price"
        id="search-max"
        inputMode="decimal"
        value={form.maxPrice}
        onChange={set('maxPrice')}
        placeholder="₹"
      />
      <div className="flex items-end gap-2 sm:col-span-2">
        <Button type="submit">Search</Button>
        <Button variant="secondary" onClick={clear}>
          Clear
        </Button>
      </div>
    </form>
  );
}
