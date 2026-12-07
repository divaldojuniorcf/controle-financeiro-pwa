// Oferta para ativar o Face ID / Touch ID logo depois de entrar com o PIN (combinado com a usuária):
// aparece a cada entrada com PIN, também na primeira (depois do código de recuperação), até a pessoa
// ativar ou tocar em "Não perguntar mais". "Agora não" só pula desta vez.
// Desativar em Parâmetros conta como "Não perguntar mais" (a pessoa escolheu não usar).

export interface SituacaoBiometria {
  /** O aparelho tem Face ID / Touch ID disponível para chaves de acesso. */
  aparelhoSuporta: boolean;
  /** Já está ativado neste aparelho. */
  ativada: boolean;
  /** A pessoa tocou em "Não perguntar mais" (ou desativou em Parâmetros). */
  naoPerguntar: boolean;
}

export function deveOferecerBiometria(s: SituacaoBiometria): boolean {
  return s.aparelhoSuporta && !s.ativada && !s.naoPerguntar;
}

export type RespostaOferta = "ativou" | "agora-nao" | "nao-perguntar";

/** Valor de "não perguntar mais" depois da resposta da pessoa. */
export function naoPerguntarDepois(atual: boolean, r: RespostaOferta): boolean {
  return r === "nao-perguntar" ? true : atual;
}
