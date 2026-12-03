import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, ApiError, formatEuros, getToken, setToken, type Candidate, type Product } from "./api";

export function App() {
  const [token, setTokenState] = useState(getToken());

  const logout = () => {
    setToken("");
    setTokenState("");
  };

  return (
    <main>
      <h1>Vigie</h1>
      <p>Suivi de prix et alertes de bonnes affaires.</p>
      {token ? (
        <Products onUnauthorized={logout} onLogout={logout} />
      ) : (
        <TokenForm
          onSubmit={(t) => {
            setToken(t);
            setTokenState(t);
          }}
        />
      )}
    </main>
  );
}

function TokenForm({ onSubmit }: { onSubmit: (token: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onSubmit(value.trim());
      }}
    >
      <label>
        Jeton d'accès
        <input type="password" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" />
      </label>
      <button type="submit">Entrer</button>
    </form>
  );
}

function Products({ onUnauthorized, onLogout }: { onUnauthorized: () => void; onLogout: () => void }) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [error, setError] = useState("");

  const handle = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) return onUnauthorized();
      setError(e instanceof Error ? e.message : "Erreur inconnue.");
    },
    [onUnauthorized],
  );

  const reload = useCallback(() => api.list().then(setProducts).catch(handle), [handle]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setError("");
    try {
      await api.add({
        name: String(data.get("name") ?? ""),
        query: String(data.get("query") ?? ""),
        targetPrice: String(data.get("targetPrice") ?? ""),
      });
      form.reset();
      await reload();
    } catch (err) {
      handle(err);
    }
  };

  const remove = async (id: number) => {
    setError("");
    try {
      await api.remove(id);
      await reload();
    } catch (err) {
      handle(err);
    }
  };

  const follow = async (c: Candidate, query: string) => {
    setError("");
    try {
      await api.add({ name: c.title.slice(0, 100), query, externalId: c.productId });
      await reload();
    } catch (err) {
      handle(err);
    }
  };

  return (
    <>
      <Search onFollow={follow} onError={handle} followedIds={new Set((products ?? []).map((p) => p.externalId).filter(Boolean))} />

      <form onSubmit={add} className="form">
        <h2>Ajouter à la main</h2>
        <label>
          Nom
          <input name="name" required maxLength={100} placeholder="Pixel 10a" />
        </label>
        <label>
          Recherche (facultatif)
          <input name="query" maxLength={100} placeholder="identique au nom par défaut" />
        </label>
        <label>
          Prix cible en € (facultatif)
          <input name="targetPrice" inputMode="decimal" placeholder="399,90" />
        </label>
        <button type="submit">Ajouter</button>
      </form>

      {error && <p role="alert" className="erreur">{error}</p>}

      <h2>Produits suivis</h2>
      {products === null ? (
        <p className="etat">Chargement…</p>
      ) : products.length === 0 ? (
        <p className="etat">Aucun produit pour l'instant.</p>
      ) : (
        <ul className="liste">
          {products.map((p) => (
            <li key={p.id}>
              <div>
                <strong>{p.name}</strong>
                <div className="etat">
                  {p.targetPriceCents !== null ? `Cible : ${formatEuros(p.targetPriceCents)}` : "Pas de prix cible"}
                </div>
              </div>
              <button type="button" onClick={() => remove(p.id)} aria-label={`Supprimer ${p.name}`}>
                Supprimer
              </button>
            </li>
          ))}
        </ul>
      )}

      <p>
        <button type="button" className="lien" onClick={onLogout}>
          Se déconnecter
        </button>
      </p>
    </>
  );
}

function Search({
  onFollow,
  onError,
  followedIds,
}: {
  onFollow: (c: Candidate, query: string) => Promise<void>;
  onError: (e: unknown) => void;
  followedIds: Set<string | null>;
}) {
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState<{ query: string; candidates: Candidate[]; today: number; month: number } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading || q.trim().length < 2) return;
    setLoading(true);
    try {
      const r = await api.search(q.trim());
      setDone({ query: q.trim(), candidates: r.candidates, today: r.searchesToday, month: r.searchesThisMonth });
    } catch (err) {
      onError(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section>
      <form onSubmit={submit}>
        <h2>Rechercher un produit</h2>
        <label>
          Nom du produit
          <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={100} placeholder="Pixel 10a" />
        </label>
        <button type="submit" disabled={loading}>
          {loading ? "Recherche…" : "Rechercher"}
        </button>
      </form>

      {done && (
        <>
          <p className="etat">
            Recherches utilisées : {done.today} aujourd'hui, {done.month} ce mois-ci (limites : 10 et 200).
          </p>
          {done.candidates.length === 0 ? (
            <p className="etat">Aucun résultat neuf pour « {done.query} ».</p>
          ) : (
            <ul className="liste">
              {done.candidates.map((c) => (
                <li key={c.productId}>
                  <div>
                    <strong>{c.title}</strong>
                    <div className="etat">
                      dès {formatEuros(c.minPriceCents)} · {c.offers.length} offre(s) :{" "}
                      {[...new Set(c.offers.map((o) => o.merchant))].join(", ")}
                    </div>
                  </div>
                  <button type="button" disabled={followedIds.has(c.productId)} onClick={() => onFollow(c, done.query)}>
                    {followedIds.has(c.productId) ? "Suivi" : "Suivre"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
