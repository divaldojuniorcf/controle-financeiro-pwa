// O que mudou em cada atualização (a mais recente no topo), em src/app/novidades.json.
// O mesmo arquivo é publicado como novidades.json para a página /admin mostrar o que será liberado.
// A tela de novidades só aparece para as versões que o dono liberou em /admin.
import lista from "./novidades.json";

export interface Novidade {
  /** Identificador único e crescente (data da atualização, aaaa-mm-dd). */
  versao: string;
  titulo: string;
  itens: string[];
}

export const NOVIDADES: Novidade[] = lista;

export const VERSAO_NOVIDADES = NOVIDADES[0]!.versao;

/**
 * Novidades a mostrar: liberadas pelo dono (versão ≤ liberada) e ainda não vistas neste aparelho
 * (no máximo as 3 últimas; quem nunca viu nenhuma vê só a mais recente liberada).
 */
export function novidadesNaoVistas(vista: string | null, liberada: string | null, lista: Novidade[] = NOVIDADES): Novidade[] {
  if (!liberada) return [];
  return lista
    .filter((n) => n.versao <= liberada && (vista === null || n.versao > vista))
    .slice(0, vista === null ? 1 : 3);
}
