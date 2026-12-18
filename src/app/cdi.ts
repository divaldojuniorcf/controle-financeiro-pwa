// Busca a série do CDI diário (série 12 do Banco Central) para os investimentos em % do CDI e guarda uma
// cópia no aparelho. É dado público: a consulta não leva nenhum dado da usuária. Sem internet, usa a cópia.
import { juntarSeries, serieDoBancoCentral, type SerieCDI } from "../core/cdi";
import { edate, isoParaSerial, serialParaIso } from "../core/datas";
import type { DataISO } from "../core/tipos";
import { lerSerieCDILocal, salvarSerieCDILocal } from "../storage/db";

const br = (iso: DataISO) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const url = (de: DataISO, ate: DataISO) =>
  `https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json&dataInicial=${br(de)}&dataFinal=${br(ate)}`;

async function baixar(de: DataISO, ate: DataISO): Promise<SerieCDI> {
  // O Banco Central aceita até 10 anos por consulta: busca em pedaços de 9 anos.
  let serie: SerieCDI = { dias: [] };
  for (let ini = isoParaSerial(de); ini <= isoParaSerial(ate); ini = edate(ini, 108)) {
    const fim = Math.min(edate(ini, 108) - 1, isoParaSerial(ate));
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10_000);
    try {
      const r = await fetch(url(serialParaIso(ini), serialParaIso(fim)), { signal: ctrl.signal, cache: "no-store" });
      if (r.status === 404) continue; // período sem dias úteis publicados
      if (!r.ok) throw new Error(`Banco Central respondeu ${r.status}`);
      serie = juntarSeries(serie, serieDoBancoCentral(await r.json()));
    } finally {
      clearTimeout(t);
    }
  }
  return serie;
}

/** Série do CDI desde `desde` até hoje: usa a cópia do aparelho e completa pela internet (uma vez por dia). */
export async function carregarSerieCDI(desde: DataISO, hoje: DataISO): Promise<SerieCDI | null> {
  const local = await lerSerieCDILocal().catch(() => null);
  const temInicio = !!local?.dias.length && local.dias[0]![0] <= desde;
  if (local && temInicio && local.buscadoEm === hoje) return local;
  try {
    const novo = temInicio ? await baixar(local!.dias.at(-1)![0], hoje) : await baixar(desde, hoje);
    const junto = juntarSeries(temInicio ? local : null, novo);
    if (junto.dias.length) await salvarSerieCDILocal({ dias: junto.dias, buscadoEm: hoje }).catch(() => undefined);
    return junto.dias.length ? junto : local;
  } catch {
    return local; // sem internet ou Banco Central fora do ar: segue com a cópia
  }
}
