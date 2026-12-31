import { useState } from 'react';
import { Route, Routes } from 'react-router';
import { useSide } from '../shared/side.tsx';
import { Fresh } from '../studio/staff/fresh.tsx';
import { Frame, NotFound } from '../studio/staff/frame.tsx';
import { Gate } from '../studio/staff/gate.tsx';
import { Artists, EditArtist, NewArtist } from './artists.tsx';
import { Home } from './home.tsx';
import { OfficeOrder, Orders } from './orders.tsx';

const LINKS: [string, string][] = [['/orders', 'Orders'], ['/artists', 'Artists']];

/** The gallery owner's side. */
export function OfficeRoutes() {
  const { settings } = useSide();
  // Kept here so Back from an order returns to the same results. Never in the address, because it may be a buyer's name.
  const [search, setSearch] = useState('');
  return (
    <Gate role="owner" frame={(inside, me, change) => <Frame side="office" name={`${settings.name} office`} links={LINKS} me={me} change={change}>{inside}</Frame>}>
      {me => (
        <Routes>
          <Route index element={<Home me={me} />} />
          <Route path="orders" element={<Orders search={search} onSearch={setSearch} />} />
          <Route path="orders/:id" element={<Fresh page={OfficeOrder} />} />
          <Route path="artists" element={<Artists />} />
          <Route path="artists/new" element={<NewArtist />} />
          <Route path="artists/:id" element={<Fresh page={EditArtist} />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      )}
    </Gate>
  );
}
