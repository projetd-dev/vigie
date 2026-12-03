import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Container,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { api, ApiError, formatCapacity, formatEuros, getToken, setToken, type Candidate, type Product } from "./api";
import { ProductDetail } from "./ProductDetail";
import { SearchBox } from "./SearchBox";

export function App() {
  const [token, setTokenState] = useState(getToken());

  const logout = () => {
    setToken("");
    setTokenState("");
  };

  return (
    <Container maxWidth="sm" sx={{ py: 3 }}>
      <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>
        Vigie
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        Suivi de prix et alertes de bonnes affaires.
      </Typography>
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
    </Container>
  );
}

function TokenForm({ onSubmit }: { onSubmit: (token: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <Stack
      component="form"
      spacing={2}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (value.trim()) onSubmit(value.trim());
      }}
    >
      <TextField label="Jeton d'accès" type="password" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" />
      <Button type="submit" variant="contained">
        Entrer
      </Button>
    </Stack>
  );
}

function Products({ onUnauthorized, onLogout }: { onUnauthorized: () => void; onLogout: () => void }) {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<number | null>(null);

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

  const follow = async (c: Candidate, query: string, capacityGb: number | null) => {
    setError("");
    try {
      // Le produit est un modèle (la recherche saisie), pas la ligne choisie : toutes les offres correspondantes seront suivies
      const name = capacityGb === null ? query : `${query} ${formatCapacity(capacityGb)}`;
      await api.add({ name: name.slice(0, 100), query, externalId: c.productId, capacityGb });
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

  if (selected !== null) {
    return <ProductDetail productId={selected} onBack={() => setSelected(null)} onUnauthorized={onUnauthorized} />;
  }

  return (
    <Stack spacing={3}>
      <SearchBox
        followedIds={new Set((products ?? []).map((p) => p.externalId).filter((x): x is string => !!x))}
        onFollow={follow}
        onError={handle}
      />

      {error && <Alert severity="error">{error}</Alert>}

      <Box>
        <Typography variant="h6" sx={{ mb: 1 }}>
          Produits suivis
        </Typography>
        {products === null ? (
          <Typography color="text.secondary">Chargement…</Typography>
        ) : products.length === 0 ? (
          <Typography color="text.secondary">Aucun produit pour l'instant. Utilisez la recherche ci-dessus.</Typography>
        ) : (
          <Stack spacing={1}>
            {products.map((p) => (
              <Card key={p.id} variant="outlined">
                <CardContent sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2, "&:last-child": { pb: 2 } }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 600 }}>{p.name}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {p.capacityGb !== null && !p.name.includes(formatCapacity(p.capacityGb)) ? `${formatCapacity(p.capacityGb)} · ` : ""}
                      {p.targetPriceCents !== null ? `Cible : ${formatEuros(p.targetPriceCents)}` : "Pas de prix cible"}
                    </Typography>
                  </Box>
                  <Button size="small" onClick={() => setSelected(p.id)} aria-label={`Détails de ${p.name}`}>
                    Détails
                  </Button>
                  <Button color="error" size="small" onClick={() => remove(p.id)} aria-label={`Supprimer ${p.name}`}>
                    Supprimer
                  </Button>
                </CardContent>
              </Card>
            ))}
          </Stack>
        )}
      </Box>

      <Accordion variant="outlined" disableGutters>
        <AccordionSummary>Ajouter à la main</AccordionSummary>
        <AccordionDetails>
          <Stack component="form" onSubmit={add} spacing={2}>
            <TextField name="name" label="Nom" required slotProps={{ htmlInput: { maxLength: 100 } }} />
            <TextField name="query" label="Recherche (facultatif)" slotProps={{ htmlInput: { maxLength: 100 } }} />
            <TextField name="targetPrice" label="Prix cible en € (facultatif)" placeholder="399,90" slotProps={{ htmlInput: { inputMode: "decimal" } }} />
            <Button type="submit" variant="contained">
              Ajouter
            </Button>
          </Stack>
        </AccordionDetails>
      </Accordion>

      <Box>
        <Button size="small" onClick={onLogout}>
          Se déconnecter
        </Button>
      </Box>
    </Stack>
  );
}
