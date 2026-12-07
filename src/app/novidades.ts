// O que mudou em cada atualização. A mais recente fica no topo.
// Ao publicar uma atualização que valha avisar, acrescente uma entrada aqui com uma versão nova.

export interface Novidade {
  /** Identificador único e crescente (data da atualização, aaaa-mm-dd). */
  versao: string;
  titulo: string;
  itens: string[];
}

export const NOVIDADES: Novidade[] = [
  {
    versao: "2026-12-10",
    titulo: "Novidades no seu app",
    itens: [
      "Contas instantâneas: fale o que gastou (ex.: \"abasteci 50 reais no dinheiro, categoria transporte\"), confira e salve com um toque.",
      "Posso comprar?: informe o produto, o valor e como vai pagar. O app diz se você pode comprar ou a partir de quando poderá.",
      "Cartão de crédito: compras no cartão entram na fatura certa. Informe o dia do vencimento e do fechamento em Parâmetros.",
      "Esqueceu o PIN? Agora há um código de recuperação: guarde-o quando ele aparecer e use em \"Esqueci o PIN\".",
      "Entre com Face ID / Touch ID: ative em Parâmetros → Segurança (iPhone com iOS 18 ou mais novo).",
      "Lançamentos: em Repetir = Mensal, escolha em quantas vezes a conta se repete. Cada parcela aparece com (1/10), (2/10)… no nome.",
      "Lançamentos: botão \"Duplicar\" para criar um lançamento parecido mudando só o necessário.",
      "Contas a Pagar e a Receber: pesquise uma conta pelo nome, em qualquer data.",
      "Lembretes: além do aviso às 9h da véspera, chega um aviso às 5h com as contas que vencem no dia.",
      "Dashboard: ao escolher uma data, o saldo soma do dia 1 do mês até ela.",
      "Atenção: as contas mensais não são mais criadas sozinhas para os próximos meses. Agora você escolhe quantas vezes ao lançar.",
      "A barra de baixo desliza para o lado para mostrar todas as telas.",
    ],
  },
];

/** Versão mais recente das novidades. */
export const VERSAO_NOVIDADES = NOVIDADES[0]!.versao;

/** Novidades que este aparelho ainda não viu (no máximo as 3 últimas). */
export function novidadesNaoVistas(vista: string | null, lista: Novidade[] = NOVIDADES): Novidade[] {
  return lista.filter((n) => vista === null || n.versao > vista).slice(0, vista === null ? 1 : 3);
}
