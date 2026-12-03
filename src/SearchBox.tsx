import { useState, type KeyboardEvent } from "react";
import { Autocomplete, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, InputAdornment, Stack, TextField, Typography } from "@mui/material";
import { api, formatCapacity, formatEuros, type Candidate } from "./api";

type Props = {
  followedIds: Set<string>;
  onFollow: (c: Candidate, query: string, capacityGb: number | null) => Promise<void>;
  onError: (e: unknown) => void;
};

/**
 * Barre de recherche avec résultats en liste déroulante.
 * La recherche part sur Entrée ou sur le bouton (pas à chaque frappe : le quota est limité).
 * Choisir un résultat le suit directement.
 */
export function SearchBox({ followedIds, onFollow, onError }: Props) {
  const [input, setInput] = useState("");
  const [options, setOptions] = useState<Candidate[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState<string | null>(null);
  const [asking, setAsking] = useState<Candidate | null>(null);
  const [usage, setUsage] = useState<{ day: number; month: number } | null>(null);

  const search = async (raw: string) => {
    const q = raw.trim();
    if (loading || q.length < 2) return;
    setLoading(true);
    setOpen(true);
    try {
      const r = await api.search(q);
      setOptions(r.candidates);
      setSearched(q);
      setUsage({ day: r.searchesToday, month: r.searchesThisMonth });
    } catch (e) {
      setOpen(false);
      onError(e);
    } finally {
      setLoading(false);
    }
  };

  const finish = async (c: Candidate, capacityGb: number | null) => {
    await onFollow(c, searched ?? input, capacityGb);
    setInput("");
    setOptions([]);
    setSearched(null);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    // Entrée sans option en surbrillance : lance la recherche
    if (e.key === "Enter" && !(e.currentTarget.querySelector("[aria-selected='true'].Mui-focused"))) {
      e.preventDefault();
      void search(input);
    }
  };

  return (
    <Box>
      <Autocomplete<Candidate, false, false, true>
        freeSolo
        open={open}
        onOpen={() => setOpen(searched !== null || loading)}
        onClose={() => setOpen(false)}
        options={options}
        loading={loading}
        loadingText="Recherche en cours…"
        noOptionsText={searched ? `Aucun résultat neuf pour « ${searched} »` : "Appuyez sur Entrée pour rechercher"}
        inputValue={input}
        onInputChange={(_, v, reason) => {
          setInput(v);
          if (reason === "input") {
            setOptions([]);
            setSearched(null);
            setOpen(false);
          }
        }}
        filterOptions={(x) => x}
        getOptionLabel={(o) => (typeof o === "string" ? o : o.title)}
        getOptionKey={(o) => (typeof o === "string" ? o : o.productId)}
        getOptionDisabled={(o) => typeof o !== "string" && followedIds.has(o.productId)}
        onChange={(_, value) => {
          if (value && typeof value !== "string") {
            // Capacité absente du titre : on la demande
            if (value.capacityGb === null) setAsking(value);
            else void finish(value, value.capacityGb);
          }
        }}
        renderOption={(props, o) => {
          const { key, ...rest } = props as typeof props & { key: string };
          return (
            <li key={key} {...rest}>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 600, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                  {o.title}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {followedIds.has(o.productId) ? "Déjà suivi · " : ""}{o.capacityGb !== null ? `${formatCapacity(o.capacityGb)} · ` : "capacité non précisée · "}dès {formatEuros(o.minPriceCents)} · {o.offers.length} offre(s) :{" "}
                  {[...new Set(o.offers.map((x) => x.merchant))].join(", ")}
                </Typography>
              </Box>
            </li>
          );
        }}
        renderInput={(params) => (
          <TextField
            {...params}
            label="Rechercher un produit"
            placeholder="Pixel 10a"
            onKeyDown={onKeyDown}
            slotProps={{
              inputLabel: params.slotProps.inputLabel,
              htmlInput: { ...params.slotProps.htmlInput, maxLength: 100, enterKeyHint: "search" },
              input: {
                ...params.slotProps.input,
                endAdornment: (
                  <InputAdornment position="end">
                    {loading ? (
                      <CircularProgress size={20} />
                    ) : (
                      <IconButton aria-label="Rechercher" onClick={() => void search(input)} edge="end">
                        <span aria-hidden>🔍</span>
                      </IconButton>
                    )}
                  </InputAdornment>
                ),
              },
            }}
          />
        )}
      />
      <Dialog open={asking !== null} onClose={() => setAsking(null)} fullWidth maxWidth="xs">
        <DialogTitle>Quelle capacité suivre ?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Le titre choisi n'indique pas la capacité. Les prix diffèrent selon le stockage : seules les offres de la capacité choisie seront suivies.
          </Typography>
          <Stack spacing={1}>
            {[128, 256, 512].map((gb) => (
              <Button key={gb} variant="outlined" onClick={() => { const c = asking!; setAsking(null); void finish(c, gb); }}>
                {formatCapacity(gb)}
              </Button>
            ))}
            <Button onClick={() => { const c = asking!; setAsking(null); void finish(c, null); }}>Toutes les capacités</Button>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAsking(null)}>Annuler</Button>
        </DialogActions>
      </Dialog>

      {usage && (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
          Recherches utilisées : {usage.day} aujourd'hui, {usage.month} ce mois-ci (limites : 10 et 200).
        </Typography>
      )}
    </Box>
  );
}
