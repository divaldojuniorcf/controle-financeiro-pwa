// Qual versão das novidades o dono liberou (página /admin). Sem internet, vale a última conhecida.
import { lerNovidadesLiberadas, salvarNovidadesLiberadas } from "../storage/db";

const URL_SERVIDOR = (import.meta.env.VITE_URL_LEMBRETES ?? "").replace(/\/$/, "");

export async function versaoLiberada(): Promise<string | null> {
  if (!URL_SERVIDOR) return lerNovidadesLiberadas();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 4000);
  try {
    const r = await fetch(`${URL_SERVIDOR}/novidades/liberada`, { signal: ctrl.signal, cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    const { versao } = (await r.json()) as { versao?: string | null };
    const v = typeof versao === "string" && /^\d{4}-\d{2}-\d{2}$/.test(versao) ? versao : null;
    await salvarNovidadesLiberadas(v);
    return v;
  } catch {
    return lerNovidadesLiberadas();
  } finally {
    clearTimeout(t);
  }
}
