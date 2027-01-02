import type { Item } from '../sim/race';

const P: Record<Item, string> = {
  turbo: 'M28 4 12 26h10l-4 18 18-24H25Z',
  missil: 'M38 6c-9 1-17 6-22 14l-8 2-4 7 9 1 7 7 1 9 7-4 2-8c8-4 13-12 14-22ZM30 20a4 4 0 1 1 0-8 4 4 0 0 1 0 8ZM8 36l-4 8 8-4Z',
  mina: 'M24 4l3 7a14 14 0 0 1 6 2l7-3-3 7a14 14 0 0 1 2 6l7 3-7 3a14 14 0 0 1-2 6l3 7-7-3a14 14 0 0 1-6 2l-3 7-3-7a14 14 0 0 1-6-2l-7 3 3-7a14 14 0 0 1-2-6l-7-3 7-3a14 14 0 0 1 2-6L8 10l7 3a14 14 0 0 1 6-2ZM24 18a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z',
  escudo: 'M24 3 42 9v14c0 11-7 18-18 22C13 41 6 34 6 23V9ZM24 11 14 14v9c0 7 4 11 10 14Z',
  pulso: 'M24 20a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 12a17 17 0 0 0 0 24l4-4a11 11 0 0 1 0-16ZM36 12l-4 4a11 11 0 0 1 0 16l4 4a17 17 0 0 0 0-24ZM5 5a27 27 0 0 0 0 38l4-4A21 21 0 0 1 9 9ZM43 5l-4 4a21 21 0 0 1 0 30l4 4a27 27 0 0 0 0-38Z',
};
export const ITEM_TEXT: Record<Item, string> = { turbo: 'Turbo', missil: 'Míssil', mina: 'Mina', escudo: 'Escudo', pulso: 'Pulso' };
export const ITEM_COLOR: Record<Item, string> = { turbo: '#ff8a1f', missil: '#ff3b30', mina: '#ffd21f', escudo: '#35dcff', pulso: '#c77dff' };
export const ItemIcon = ({ item }: { item: Item }) => <svg viewBox="0 0 48 48" aria-hidden><path d={P[item]} fill="currentColor" fillRule="evenodd" /></svg>;
