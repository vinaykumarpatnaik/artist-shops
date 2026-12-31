import type { ReactNode } from 'react';
import { useParams } from 'react-router';

/** Starts a page over when the address names another thing, so nothing typed for one ends up on the other. */
export function Fresh({ page: Page }: { page(props: { id: string }): ReactNode }) { const { id = '' } = useParams(); return <Page key={id} id={id} />; }
