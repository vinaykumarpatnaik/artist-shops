import type { Artist, Customer, Line, Me, ParcelEvent, ParcelState, Work } from '../shared/types.ts';

export type SideName = 'shop' | 'studio' | 'office';
/** Without the artist's name, which is looked up so a new name shows everywhere at once. */
export type SavedWork = Omit<Work, 'artistName'>;
export interface SavedParcel {
  id: string; artistId: string; artistName: string; state: ParcelState; version: number; lines: Line[];
  goods: number; delivery: number; tax: number; total: number; fee: number; refunded: number; tracking: string; events: ParcelEvent[];
}
export interface SavedOrder {
  id: string; access: string; state: 'waiting' | 'paid' | 'cancelled'; placedAt: number; expiresAt: number; paidAt: number | null; needsConfirm: boolean;
  customer: Customer; forgotten: boolean; deliveryId: string; deliveryName: string; currency: string; parcels: SavedParcel[];
}
export interface State {
  artists: Artist[]; people: Me[];
  /** Newest first, as the studio lists them. */
  works: SavedWork[];
  orders: SavedOrder[];
  /** Which order a checkout key stands for, and what was in it. The content is erased together with the buyer's details. */
  checkouts: Record<string, { order: string; mark: string | null }>;
  signedIn: Record<SideName, string | null>;
}
/** What the gallery and the orders share. The state is replaced as a whole when a change fails half-way. */
export interface Room { state: State; now(): number; changes: number }
