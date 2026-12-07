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
    titulo: "Contas instantâneas e Posso comprar?",
    itens: [
      "Contas instantâneas: fale o que gastou (ex.: \"abasteci 50 reais no dinheiro, categoria transporte\"), confira e salve. À vista entra direto em Contas Pagas; no cartão, entra na fatura.",
      "Posso comprar?: informe o produto, o valor e como vai pagar. O app simula nas suas contas e responde se pode comprar ou a partir de quando poderá.",
      "Cartão de crédito: informe em Parâmetros o dia do vencimento e do fechamento da fatura.",
      "A barra de abas agora desliza para o lado para mostrar todas as telas.",
    ],
  },
  {
    versao: "2026-12-09",
    titulo: "Recuperar o PIN, Face ID e parcelas",
    itens: [
      "Esqueceu o PIN? Agora há um código de recuperação: guarde-o quando ele aparecer e use em \"Esqueci o PIN\" para criar um PIN novo sem perder os dados.",
      "Face ID / Touch ID: ative em Parâmetros → Segurança e entre sem digitar o PIN (iPhone com iOS 18 ou mais novo).",
      "Lançamentos: em Repetir = Mensal, escolha quantas vezes. Todas as parcelas são criadas na hora, com (1/10), (2/10)… no nome. A geração automática de 3 meses saiu.",
      "Lançamentos: botão \"Duplicar\" para criar um lançamento parecido mudando só o necessário.",
    ],
  },
  {
    versao: "2026-12-08",
    titulo: "Pesquisa, aviso às 5h e saldo acumulado",
    itens: [
      "Contas a Pagar e a Receber: novo campo para pesquisar uma conta pelo nome, em qualquer data.",
      "Lembretes: além do aviso às 9h da véspera, chega um aviso às 5h com as contas que vencem no dia.",
      "Dashboard: ao escolher uma data, o bloco soma do dia 1 do mês até ela e mostra se está em superávit ou déficit.",
    ],
  },
  {
    versao: "2026-12-07",
    titulo: "Pix, boleto, calendário e convites",
    itens: [
      "Contas a Pagar e a Receber: o calendário da data escolhida mostra bolinhas nos dias com contas (vermelha = em aberto, verde = tudo baixado).",
      "Lançamentos: guarde o Pix copia e cola ou a linha digitável do boleto. Em Contas a Pagar, o botão \"Pagar\" copia o código para colar no app do banco.",
      "Contas mensais repetem o Pix nos próximos meses (boleto não, porque muda todo mês).",
      "O app agora é usado por convite, e se atualiza sozinho quando há versão nova.",
      "Esta tela: sempre que houver novidades, elas aparecem aqui na primeira vez que você abrir o app.",
    ],
  },
];

/** Versão mais recente das novidades. */
export const VERSAO_NOVIDADES = NOVIDADES[0]!.versao;

/** Novidades que este aparelho ainda não viu (no máximo as 3 últimas). */
export function novidadesNaoVistas(vista: string | null, lista: Novidade[] = NOVIDADES): Novidade[] {
  return lista.filter((n) => vista === null || n.versao > vista).slice(0, vista === null ? 1 : 3);
}
