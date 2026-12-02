import type { Good, TokenType } from '../engine/types.ts';

export const TOKEN_INFO: Record<TokenType, { label: string; plural: string }> = {
  spices: { label: 'Spices', plural: 'spices' },
  tea: { label: 'Tea', plural: 'tea' },
  sugar: { label: 'Sugar', plural: 'sugar' },
  ivory: { label: 'Ivory', plural: 'ivory' },
  cacao: { label: 'Cacao', plural: 'cacao' },
  gold: { label: 'Gold', plural: 'gold' },
};

/** Player banner colours, by turn order. Chosen to stay distinct from the goods colours. */
export const PLAYER_COLORS = ['#56c1b6', '#ee9a4b', '#b48ae6', '#ec7896'];

export function goodsPhrase(goods: readonly Good[]): string {
  const counts = new Map<Good, number>();
  for (const g of goods) counts.set(g, (counts.get(g) ?? 0) + 1);
  const parts = [...counts].map(([g, n]) => (n > 1 ? `${n} ${TOKEN_INFO[g].plural}` : TOKEN_INFO[g].plural));
  if (parts.length <= 1) return parts[0] ?? 'nothing';
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

export const LEVEL_NUMERAL = { 1: 'I', 2: 'II', 3: 'III' } as const;
