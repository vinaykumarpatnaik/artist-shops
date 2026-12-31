import { Route, Routes } from 'react-router';
import { useSide } from '../shared/side.tsx';
import { Home } from './home.tsx';
import { Order, Orders } from './orders.tsx';
import { OwnPage } from './page.tsx';
import { Fresh } from './staff/fresh.tsx';
import { Frame, NotFound } from './staff/frame.tsx';
import { Gate } from './staff/gate.tsx';
import { EditWork, NewWork } from './work.tsx';
import { Works } from './works.tsx';

const LINKS: [string, string][] = [['/orders', 'Orders'], ['/works', 'Works'], ['/page', 'My page']];

/** The artist's side. */
export function StudioRoutes() {
  const { settings } = useSide();
  return (
    <Gate role="artist" frame={(inside, me, change) => <Frame side="studio" name={`${settings.name} studio`} links={LINKS} me={me} change={change}>{inside}</Frame>}>
      {me => (
        <Routes>
          <Route index element={<Home me={me} />} />
          <Route path="orders" element={<Orders />} />
          <Route path="orders/:id" element={<Fresh page={Order} />} />
          <Route path="works" element={<Works />} />
          <Route path="works/new" element={<NewWork />} />
          <Route path="works/:id" element={<Fresh page={EditWork} />} />
          <Route path="page" element={<OwnPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      )}
    </Gate>
  );
}
