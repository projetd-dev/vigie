// Les crons Cloudflare sont en UTC : 8h à Paris = 07:00 UTC l'hiver, 06:00 UTC l'été.
// On déclare donc les deux heures dans wrangler.jsonc et on ne relève que si l'heure
// locale à Paris est la bonne. Pour passer à midi : COLLECT_HOUR_PARIS = 12 et crons "0 10" et "0 11".
export const COLLECT_HOUR_PARIS = 8;

export function parisHour(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).formatToParts(date);
  return Number(parts.find((p) => p.type === "hour")?.value);
}

export const isCollectTime = (date: Date) => parisHour(date) === COLLECT_HOUR_PARIS;
