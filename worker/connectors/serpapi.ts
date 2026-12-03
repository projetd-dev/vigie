// Connecteur SerpApi (Google Shopping, France). Documentation : https://serpapi.com/google-shopping-api

export type Offer = {
  title: string;
  /** Capacité de stockage détectée dans le titre (Go), null si absente */
  capacityGb: number | null;
  merchant: string;
  productId: string | null;
  priceCents: number;
  oldPriceCents: number | null;
  /** Lien Google Shopping (https uniquement), pas la page du marchand */
  link: string | null;
  /** Marqué « PROMOTION » par Google Shopping */
  promo: boolean;
};

export type Candidate = {
  productId: string;
  title: string;
  /** Capacité détectée sur au moins une offre du groupe, null si inconnue */
  capacityGb: number | null;
  offers: Offer[];
  minPriceCents: number;
};

// Marchands de reconditionné ou d'occasion : leurs prix ne sont pas comparables au neuf.
const EXCLUDED_MERCHANTS = [
  "back market",
  "backmarket",
  "refurbed",
  "reebelo",
  "leboncoin",
  "recommerce",
  "certideal",
  "rebuy",
  "cash converters",
  "vinted",
];

type RawResult = {
  title?: unknown;
  product_id?: unknown;
  product_link?: unknown;
  source?: unknown;
  price?: unknown;
  extracted_price?: unknown;
  old_price?: unknown;
  extracted_old_price?: unknown;
  tag?: unknown;
  extensions?: unknown;
  second_hand_condition?: unknown;
};

const toCents = (euros: unknown): number | null =>
  typeof euros === "number" && Number.isFinite(euros) && euros > 0 ? Math.round(euros * 100) : null;

/** N'accepte que les liens https (le lien est affiché à l'utilisateur). */
function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const u = new URL(value);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Forme canonique envoyée à Google : espaces normalisés, minuscules puis majuscule à chaque mot
 * (« pixel 10a » et « PIXEL 10A » donnent « Pixel 10a »).
 * Constaté : la casse de la requête modifiait les résultats renvoyés. On envoie donc toujours la même forme.
 */
export function canonicalQuery(query: string): string {
  return query
    .trim()
    .replace(/\s+/g, " ")
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}

export const SERPAPI_BASE = "https://serpapi.com";

/**
 * Base d'URL : surchargeable seulement vers localhost (tests locaux avec un faux serveur),
 * jamais vers un hôte distant (la clé API partirait avec la requête).
 */
export function resolveBase(override?: string): string {
  if (!override) return SERPAPI_BASE;
  try {
    const u = new URL(override);
    if (["localhost", "127.0.0.1"].includes(u.hostname)) return u.origin;
  } catch {
    /* ignoré */
  }
  return SERPAPI_BASE;
}

export function buildSearchUrl(query: string, apiKey: string, base: string = SERPAPI_BASE): string {
  const params = new URLSearchParams({ engine: "google_shopping", q: query, gl: "fr", hl: "fr", api_key: apiKey });
  return `${base}/search.json?${params}`;
}

const STORAGE_SIZES_GB = [32, 64, 128, 256, 512, 1024, 2048];

/**
 * Extrait la capacité de stockage d'un titre : « 8GB/128GB » → 128, « 1 To » → 1024.
 * Les valeurs de RAM (≤ 16 Go) et les nombres hors tailles usuelles sont ignorés.
 */
export function extractCapacityGb(title: string): number | null {
  const found: number[] = [];
  for (const m of title.matchAll(/(\d{1,4})\s?(go|gb|to|tb)\b/gi)) {
    const n = Number(m[1]) * (/^t/i.test(m[2]!) ? 1024 : 1);
    if (STORAGE_SIZES_GB.includes(n)) found.push(n);
  }
  return found.length ? Math.max(...found) : null;
}

/** Garde les offres de la capacité demandée. Capacité inconnue dans le titre : écartée (prudence). */
export function filterByCapacity(offers: Offer[], capacityGb: number | null): Offer[] {
  if (capacityGb === null) return offers;
  return offers.filter((o) => o.capacityGb === capacityGb);
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Vrai si le titre contient tous les mots de la recherche (casse, accents et « 10 a » / « 10a » tolérés). */
export function matchesQuery(title: string, query: string): boolean {
  const tokens = normalize(query).split(" ").filter(Boolean);
  if (tokens.length === 0) return true;
  const t = normalize(title);
  const compact = t.replace(/ /g, "");
  return tokens.every((tok) => new RegExp(`(^| )${tok}`).test(t) || compact.includes(tok));
}

/**
 * Transforme la réponse brute en offres propres : neuf uniquement, prix réels (pas de mensualités).
 * Si `query` est fourni, ne garde que les offres dont le titre correspond (avant le calcul de la médiane).
 */
export function parseShoppingResults(raw: unknown, query?: string): Offer[] {
  const results = (raw as { shopping_results?: RawResult[] } | null)?.shopping_results;
  if (!Array.isArray(results)) return [];

  const offers: Offer[] = [];
  for (const r of results) {
    const merchant = typeof r.source === "string" ? r.source.trim() : "";
    const title = typeof r.title === "string" ? r.title.trim() : "";
    const priceCents = toCents(r.extracted_price);
    if (!merchant || !title || priceCents === null) continue;

    // Mensualité (« 67,99 €/mois x 24 ») : pas un prix d'achat
    if (typeof r.price === "string" && /\/\s*mois/i.test(r.price)) continue;
    // Occasion signalée par Google
    if (r.second_hand_condition) continue;
    if (EXCLUDED_MERCHANTS.some((m) => merchant.toLowerCase().includes(m))) continue;
    if (query && !matchesQuery(title, query)) continue;

    offers.push({
      title,
      capacityGb: extractCapacityGb(title),
      merchant,
      productId: typeof r.product_id === "string" ? r.product_id : null,
      priceCents,
      oldPriceCents: toCents(r.extracted_old_price),
      link: safeHttpsUrl(r.product_link),
      promo: r.tag === "PROMOTION" || (Array.isArray(r.extensions) && r.extensions.includes("PROMOTION")),
    });
  }
  return dropPriceOutliers(offers);
}

/** Écarte les prix très éloignés de la médiane (accessoires, erreurs) : < 30 % ou > 300 %. */
export function dropPriceOutliers(offers: Offer[]): Offer[] {
  if (offers.length < 3) return offers;
  const sorted = offers.map((o) => o.priceCents).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  return offers.filter((o) => o.priceCents >= median * 0.3 && o.priceCents <= median * 3);
}

/** Regroupe les offres par fiche produit Google ; les moins chères d'abord. */
export function groupCandidates(offers: Offer[]): Candidate[] {
  const groups = new Map<string, Offer[]>();
  for (const o of offers) {
    if (!o.productId) continue;
    groups.set(o.productId, [...(groups.get(o.productId) ?? []), o]);
  }
  return [...groups.entries()]
    .map(([productId, list]) => ({
      productId,
      // Le titre le plus court est en général le plus propre
      title: list.map((o) => o.title).reduce((a, b) => (b.length < a.length ? b : a)),
      capacityGb: list.find((o) => o.capacityGb !== null)?.capacityGb ?? null,
      offers: list,
      minPriceCents: Math.min(...list.map((o) => o.priceCents)),
    }))
    .sort((a, b) => b.offers.length - a.offers.length || a.minPriceCents - b.minPriceCents);
}

export class SearchError extends Error {}

/** Interroge SerpApi et renvoie les offres filtrées. Ne journalise jamais l'URL (elle contient la clé). */
export async function fetchOffers(
  query: string,
  apiKey: string,
  opts: { fetchImpl?: typeof fetch; baseUrl?: string } = {},
): Promise<Offer[]> {
  const { fetchImpl = fetch, baseUrl } = opts;
  const res = await fetchImpl(buildSearchUrl(canonicalQuery(query), apiKey, resolveBase(baseUrl)));
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok || data === null) throw new SearchError(`SerpApi a répondu ${res.status}.`);
  // « Google hasn't returned any results » n'est pas une panne : simplement aucun résultat
  if (data.error) {
    if (/hasn't returned any results/i.test(data.error)) return [];
    throw new SearchError(data.error);
  }
  return parseShoppingResults(data, query);
}

export async function searchShopping(query: string, apiKey: string, opts: { fetchImpl?: typeof fetch; baseUrl?: string } = {}): Promise<Candidate[]> {
  return groupCandidates(await fetchOffers(query, apiKey, opts));
}
