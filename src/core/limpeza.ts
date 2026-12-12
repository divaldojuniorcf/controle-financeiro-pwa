// "Limpar dados" (Parâmetros), combinado com a usuária: apaga lançamentos, baixas e investimentos
// para recomeçar. Mantém os parâmetros (categorias, limites, cartão, data de hoje). PIN, Face ID e
// lembretes não fazem parte do Estado e também ficam. A tela pede o PIN e oferece backup antes.
import type { Estado } from "./tipos";

export function limparDados(e: Estado): Estado {
  return { ...e, lancamentos: [], baixas: [], investimentos: [] };
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** "120 lançamentos, 45 baixas e 4 investimentos" (para a confirmação). */
export function resumoDaLimpeza(e: Estado): string {
  return `${plural(e.lancamentos.length, "lançamento", "lançamentos")}, ${plural(e.baixas.length, "baixa", "baixas")} e ${plural(e.investimentos.length, "investimento", "investimentos")}`;
}
