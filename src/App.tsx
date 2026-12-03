import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, ApiError, formatEuros, getToken, setToken, type Product } from "./api";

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

  return (
    <>
      <form onSubmit={add} className="form">
        <h2>Ajouter un produit</h2>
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
