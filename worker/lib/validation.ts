export type ProductInput = {
  name: string;
  query: string;
  targetPriceCents: number | null;
  /** Identifiant de fiche Google Shopping (chiffres), quand le produit vient de la recherche */
  externalId: string | null;
  /** Capacité de stockage suivie (Go) ; null = toutes */
  capacityGb: number | null;
};

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const MAX_TEXT = 100;
const MAX_PRICE_EUROS = 100_000;

/** Convertit un prix saisi en euros (« 399,90 », 399.9, "399") en centimes entiers. */
export function eurosToCents(input: unknown): number | null {
  if (input === null || input === undefined || input === "") return null;
  const n = typeof input === "number" ? input : Number(String(input).trim().replace(",", "."));
  if (!Number.isFinite(n) || n <= 0 || n > MAX_PRICE_EUROS) return NaN;
  return Math.round(n * 100);
}

export function parseProductInput(body: unknown): Parsed<ProductInput> {
  if (typeof body !== "object" || body === null) return { ok: false, error: "Corps de requête invalide." };
  const raw = body as Record<string, unknown>;

  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name) return { ok: false, error: "Le nom est obligatoire." };
  if (name.length > MAX_TEXT) return { ok: false, error: `Le nom est limité à ${MAX_TEXT} caractères.` };

  const queryRaw = typeof raw.query === "string" ? raw.query.trim() : "";
  const query = queryRaw || name;
  if (query.length > MAX_TEXT) return { ok: false, error: `La recherche est limitée à ${MAX_TEXT} caractères.` };

  const target = eurosToCents(raw.targetPrice);
  if (Number.isNaN(target)) return { ok: false, error: "Le prix cible doit être un montant en euros positif." };

  const ext = typeof raw.externalId === "string" ? raw.externalId.trim() : "";
  if (ext && !/^\d{1,30}$/.test(ext)) return { ok: false, error: "Identifiant produit invalide." };

  let capacityGb: number | null = null;
  if (raw.capacityGb !== undefined && raw.capacityGb !== null) {
    if (typeof raw.capacityGb !== "number" || !Number.isInteger(raw.capacityGb) || raw.capacityGb < 1 || raw.capacityGb > 4096)
      return { ok: false, error: "Capacité invalide." };
    capacityGb = raw.capacityGb;
  }

  return { ok: true, value: { name, query, targetPriceCents: target, externalId: ext || null, capacityGb } };
}

/** Valide la requête de recherche saisie (2 à 100 caractères). */
export function parseSearchQuery(q: string | null): Parsed<string> {
  const query = (q ?? "").trim().replace(/\s+/g, " ");
  if (query.length < 2) return { ok: false, error: "Saisissez au moins 2 caractères." };
  if (query.length > MAX_TEXT) return { ok: false, error: `La recherche est limitée à ${MAX_TEXT} caractères.` };
  return { ok: true, value: query };
}
