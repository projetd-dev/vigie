import { useCallback, useEffect, useMemo, useState } from "react";
import { useTheme } from "@mui/material/styles";
import { Alert, Box, Button, Card, CardContent, Chip, CircularProgress, Link, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { LineChart } from "@mui/x-charts/LineChart";
import { api, ApiError, formatCapacity, formatEuros, type History } from "./api";

const dateFr = (iso: string) => new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });

type Props = { productId: number; onBack: () => void; onUnauthorized: () => void };

export function ProductDetail({ productId, onBack, onUnauthorized }: Props) {
  const [data, setData] = useState<History | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const theme = useTheme();

  const handle = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) return onUnauthorized();
      setError(e instanceof Error ? e.message : "Erreur inconnue.");
    },
    [onUnauthorized],
  );

  const load = useCallback(() => api.history(productId).then(setData).catch(handle), [productId, handle]);

  useEffect(() => {
    void load();
  }, [load]);

  const collect = async () => {
    setBusy(true);
    setError("");
    try {
      await api.collect(productId);
    } catch (e) {
      handle(e);
    } finally {
      setBusy(false);
      await load();
    }
  };

  // Un point par jour ; null quand un marchand n'a pas de prix ce jour-là
  const chart = useMemo(() => {
    if (!data) return null;
    const days = [...new Set([...data.series.min.map((p) => p.day), ...Object.values(data.series.byMerchant).flatMap((s) => s.map((p) => p.day))])].sort();
    const line = (pts: { day: string; priceCents: number }[]) => {
      const m = new Map(pts.map((p) => [p.day, p.priceCents / 100]));
      return days.map((d) => m.get(d) ?? null);
    };
    return {
      days: days.map((d) => new Date(`${d}T12:00:00Z`)),
      series: [
        // Courbe de synthèse : couleur du texte et trait épais, pour la distinguer des marchands
        { id: "min", label: "Prix le plus bas", data: line(data.series.min), showMark: true, connectNulls: true, color: theme.palette.text.primary },
        ...Object.entries(data.series.byMerchant).map(([m, pts]) => ({ id: m, label: m, data: line(pts), showMark: true, connectNulls: true })),
      ],
    };
  }, [data, theme.palette.text.primary]);

  const lastRun = data?.runs[0];

  return (
    <Stack spacing={2}>
      <Box>
        <Button onClick={onBack} size="small">
          ← Retour
        </Button>
      </Box>

      {data ? (
        <>
          <Box>
            <Typography variant="h5" component="h2" sx={{ fontWeight: 700 }}>
              {data.product.name}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {formatCapacity(data.product.capacityGb)} ·{" "}
              {data.product.targetPriceCents !== null ? `Cible : ${formatEuros(data.product.targetPriceCents)}` : "Pas de prix cible"}
            </Typography>
          </Box>

          <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
            <Button variant="contained" onClick={collect} disabled={busy}>
              {busy ? "Relevé en cours…" : "Relever maintenant"}
            </Button>
            {busy && <CircularProgress size={20} />}
          </Stack>
          {lastRun && (
            <Typography variant="caption" color={lastRun.status === "error" ? "error" : "text.secondary"}>
              Dernier relevé : {dateFr(lastRun.ranAt)} ({lastRun.trigger === "cron" ? "automatique" : "manuel"}){" "}
              {lastRun.status === "ok" ? `· ${lastRun.offersKept} offre(s)` : `· échec : ${lastRun.error}`}
            </Typography>
          )}
        </>
      ) : (
        <Typography color="text.secondary">Chargement…</Typography>
      )}

      {error && <Alert severity="error">{error}</Alert>}

      {data && chart && (
        <Card variant="outlined">
          <CardContent>
            <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1 }}>
              Évolution des prix
            </Typography>
            {chart.days.length === 0 ? (
              <Typography color="text.secondary">Pas encore de relevé : lancez-en un pour commencer l'historique.</Typography>
            ) : (
              <LineChart
                height={300}
                sx={{ "& .MuiLineElement-root": { strokeWidth: 1.5 }, "& .MuiLineElement-series-min": { strokeWidth: 4 } }}
                xAxis={[{ data: chart.days, scaleType: "time", valueFormatter: (d: Date) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) }]}
                yAxis={[{ valueFormatter: (v: number | null) => (v === null ? "" : `${v} €`) }]}
                series={chart.series.map((s) => ({ ...s, valueFormatter: (v: number | null) => (v === null ? "—" : formatEuros(v * 100)) }))}
              />
            )}
          </CardContent>
        </Card>
      )}

      {data && data.offers.length > 0 && (
        <Card variant="outlined">
          <CardContent sx={{ overflowX: "auto" }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1 }}>
              Offres
            </Typography>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Marchand</TableCell>
                  <TableCell align="right">Prix</TableCell>
                  <TableCell>État</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.offers.map((o) => {
                  const l = o.latest;
                  return (
                    <TableRow key={o.id}>
                      <TableCell>
                        {o.url ? (
                          <Link href={o.url} target="_blank" rel="noopener noreferrer" underline="hover">
                            {o.merchant}
                          </Link>
                        ) : (
                          o.merchant
                        )}
                      </TableCell>
                      <TableCell align="right">
                        {l?.priceCents != null ? formatEuros(l.priceCents) : "—"}
                        {l?.oldPriceCents != null && (
                          <Typography variant="caption" color="text.secondary" sx={{ display: "block", textDecoration: "line-through" }}>
                            {formatEuros(l.oldPriceCents)}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={0.5} sx={{ flexWrap: "wrap", gap: 0.5 }}>
                          {l?.status === "missing" && <Chip size="small" label="Absent" />}
                          {l?.status === "to_verify" && <Chip size="small" color="warning" label="À vérifier" />}
                          {l?.promo && <Chip size="small" color="success" label="Promo" />}
                        </Stack>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}
