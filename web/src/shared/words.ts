import type { Color, Feeling, Kind, ParcelState, Size } from './types.ts';

export const FEELINGS: Record<Feeling, string> = { calm: 'Calm', cozy: 'Cozy', playful: 'Playful', bold: 'Bold', dreamy: 'Dreamy', moody: 'Moody', fresh: 'Fresh', hopeful: 'Hopeful' };
export const COLORS: Record<Color, string> = { black: 'Black', white: 'White', gray: 'Gray', blue: 'Blue', green: 'Green', yellow: 'Yellow', orange: 'Orange', red: 'Red', pink: 'Pink', brown: 'Brown' };
export const KINDS: Record<Kind, string> = { painting: 'Painting', drawing: 'Drawing', print: 'Print', textile: 'Textile', papercut: 'Paper cut' };
/** By the longest side: small up to 300 mm, medium up to 600 mm. */
export const SIZES: Record<Size, string> = { small: 'Small', medium: 'Medium', large: 'Large' };
export const sizeOf = (width: number, height: number): Size => { const longest = Math.max(width, height); return longest <= 300 ? 'small' : longest <= 600 ? 'medium' : 'large'; };
export const PARCEL_STATES: Record<ParcelState, string> = { waiting: 'Waiting for payment', new: 'To pack', packed: 'Packed', sent: 'On its way', delivered: 'Delivered', cancelled: 'Cancelled', returned: 'Returned' };
/** Nothing travels to a buyer who collects, so two states read differently for them. */
export const COLLECT_STATES: Partial<Record<ParcelState, string>> = { sent: 'Ready to collect', delivered: 'Collected' };

/** Inches first, because the demo shop is in the US. */
export function measure(width: number, height: number) {
  const inch = (mm: number) => String(Math.round((mm / 25.4) * 2) / 2).replace(/\.5$/, '½').replace(/^0½/, '½');
  return `${inch(width)} by ${inch(height)} in`;
}
