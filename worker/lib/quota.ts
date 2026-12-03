// Garde-fou du quota gratuit SerpApi (250 recherches/mois annoncées) : marge de sécurité incluse.
export const MAX_SEARCHES_PER_DAY = 10;
export const MAX_SEARCHES_PER_MONTH = 200;

export type QuotaState = { day: number; month: number };

export function quotaExceeded({ day, month }: QuotaState): string | null {
  if (day >= MAX_SEARCHES_PER_DAY) return `Limite quotidienne atteinte (${MAX_SEARCHES_PER_DAY} recherches par jour).`;
  if (month >= MAX_SEARCHES_PER_MONTH) return `Limite mensuelle atteinte (${MAX_SEARCHES_PER_MONTH} recherches par mois).`;
  return null;
}
