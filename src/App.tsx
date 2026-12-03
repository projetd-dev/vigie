import { useEffect, useState } from "react";

type Health = { ok: boolean; produits: number };

export function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [erreur, setErreur] = useState(false);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setHealth)
      .catch(() => setErreur(true));
  }, []);

  return (
    <main>
      <h1>Vigie</h1>
      <p>Suivi de prix et alertes de bonnes affaires.</p>
      <p className="etat">
        {erreur
          ? "Serveur injoignable."
          : health
            ? `Serveur opérationnel — ${health.produits} produit(s) suivi(s).`
            : "Connexion au serveur…"}
      </p>
    </main>
  );
}
