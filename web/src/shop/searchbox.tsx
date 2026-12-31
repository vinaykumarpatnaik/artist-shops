import { useEffect, useState } from 'react';
import { useGo } from '../shared/side.tsx';
import { Button, Field } from '../ui/index.tsx';
import { MOST_WORDS, writeAsk, type Ask } from './search.ts';

/** The same box on the home page and above the results. It keeps the size, price and order that were already picked. */
export function SearchBox({ ask, label }: { ask?: Ask; label: string }) {
  const go = useGo(), from = ask?.q ?? '', [words, setWords] = useState(from);
  useEffect(() => setWords(from), [from]);
  return (
    <form className="search" role="search" onSubmit={e => { e.preventDefault(); go('/works' + writeAsk({ ...ask, q: words.trim(), page: 1 })); }}>
      <Field label={label} type="search" name="q" value={words} onChange={e => setWords(e.target.value)} maxLength={MOST_WORDS} autoComplete="off" enterKeyHint="search" placeholder="A quiet Sunday, under $200" />
      <Button type="submit">Show me</Button>
    </form>
  );
}
