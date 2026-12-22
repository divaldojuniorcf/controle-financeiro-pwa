// Oferta para ativar os lembretes de vencimento ao abrir o app (combinado com a usuária), no mesmo
// jeito da oferta do Face ID: aparece depois de entrar com o PIN (também na primeira vez, depois do
// código de recuperação e da oferta do Face ID), até a pessoa ativar ou tocar em "Não perguntar mais".
// "Agora não" só pula desta vez. Desativar em Parâmetros conta como "Não perguntar mais".
// Não aparece se o aparelho não recebe notificações (no iPhone, só com o app aberto pelo ícone da
// Tela de Início) nem se a pessoa já recusou a permissão no aparelho (o iPhone não pergunta de novo).

export interface SituacaoNotificacoes {
  /** O aparelho e esta versão do app recebem notificações. */
  suportado: boolean;
  /** Os lembretes já estão ativos neste aparelho. */
  ativas: boolean;
  /** Permissão do aparelho: "default" (nunca perguntou), "granted" ou "denied". */
  permissao: string;
  /** A pessoa tocou em "Não perguntar mais" (ou desativou em Parâmetros). */
  naoPerguntar: boolean;
}

export function deveOferecerNotificacoes(s: SituacaoNotificacoes): boolean {
  return s.suportado && !s.ativas && s.permissao !== "denied" && !s.naoPerguntar;
}
