export type Product = {
  id: number;
  name: string;
  query: string;
  targetPriceCents: number | null;
  active: boolean;
  createdAt: string;
};

const TOKEN_KEY = "vigie.token";

export function getToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setToken(token: string) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* stockage indisponible : le jeton sera redemandé */
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? "Erreur serveur.", res.status);
  return data as T;
}

export const api = {
  list: () => request<Product[]>("/api/products"),
  add: (input: { name: string; query?: string; targetPrice?: string }) =>
    request<Product>("/api/products", { method: "POST", body: JSON.stringify(input) }),
  remove: (id: number) => request<{ ok: true }>(`/api/products/${id}`, { method: "DELETE" }),
};

export const formatEuros = (cents: number) =>
  new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(cents / 100);
