import { useState, type KeyboardEvent } from "react";
import { Autocomplete, Box, CircularProgress, IconButton, InputAdornment, TextField, Typography } from "@mui/material";
import { api, formatEuros, type Candidate } from "./api";

type Props = {
  followedIds: Set<string>;
  onFollow: (c: Candidate, query: string) => Promise<void>;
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
            void onFollow(value, searched ?? input).then(() => {
              setInput("");
              setOptions([]);
              setSearched(null);
            });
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
                  {followedIds.has(o.productId) ? "Déjà suivi · " : ""}dès {formatEuros(o.minPriceCents)} · {o.offers.length} offre(s) :{" "}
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
      {usage && (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
          Recherches utilisées : {usage.day} aujourd'hui, {usage.month} ce mois-ci (limites : 10 et 200).
        </Typography>
      )}
    </Box>
  );
}
