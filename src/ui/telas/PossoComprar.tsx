import { useCallback, useState } from "react";
import { novoId, useApp } from "../../app/estado";
import { categoriasDoTipo } from "../../core/dashboard";
import { formatarData, hojeDoAparelho } from "../../core/datas";
import { moeda } from "../../core/numeros";
import {
  CATEGORIA_COMPRA, frasesDasSugestoes, lancamentosDaCompra, limitePossoComprar, observacaoVencidas, possoComprar, valoresDasParcelas,
  type Resposta, type Simulacao,
} from "../../core/possoComprar";
import { Aviso, CampoData, CampoLista, CampoNumero, CampoValor, CampoTexto, Tela } from "../componentes";

const FORMAS = { vista: "À vista (dinheiro, Pix, débito)", cartao: "Cartão de crédito ou a prazo" } as const;

export function PossoComprar() {
  const { estado, alterarEstado } = useApp();
  const categorias = categoriasDoTipo(estado.parametros, "Saída");
  const [sim, setSim] = useState<Simulacao>({
    produto: "", valor: 0, data: hojeDoAparelho(), forma: "vista", parcelas: 1,
    categoria: categorias.includes(CATEGORIA_COMPRA) ? CATEGORIA_COMPRA : categorias[0],
  });
  const [resposta, setResposta] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [calculando, setCalculando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const fecharAviso = useCallback(() => setAviso(null), []);

  const mudar = (p: Partial<Simulacao>) => {
    setSim((s) => ({ ...s, ...p }));
    setResposta(null);
  };

  function verificar() {
    setErro(null);
    if (!sim.valor || sim.valor <= 0) return setErro("Informe o valor.");
    if (sim.forma === "cartao" && (!Number.isInteger(sim.parcelas) || sim.parcelas < 1 || sim.parcelas > 48))
      return setErro("Informe o número de parcelas (1 a 48).");
    setCalculando(true);
    // Deixa a tela mostrar "Calculando…" antes da busca (que testa até 1 ano de datas).
    setTimeout(() => {
      setResposta(possoComprar(estado, sim));
      setCalculando(false);
    }, 30);
  }

  function lancar() {
    const novos = lancamentosDaCompra(sim, estado.parametros.cartaoVencimento ?? null, novoId);
    if (!confirm(`Lançar ${novos.length > 1 ? `${novos.length} parcelas de` : ""} "${sim.produto || "Compra"}" em Lançamentos (Contas a Pagar)?`)) return;
    alterarEstado((s) => ({ ...s, lancamentos: [...s.lancamentos, ...novos] }));
    setAviso(`Compra lançada: ${novos.length} lançamento${novos.length > 1 ? "s" : ""} em Contas a Pagar.`);
    setResposta(null);
  }

  const parcela = sim.forma === "cartao" && sim.valor > 0 && sim.parcelas >= 1 ? valoresDasParcelas(sim.valor, Math.trunc(sim.parcelas))[0] ?? null : null;

  return (
    <Tela
      titulo="Posso comprar?"
      ajuda={`Simula a compra nas suas contas cadastradas. Não pode se as saídas do mês chegarem a ${Math.round(limitePossoComprar(estado.parametros) * 100)}% das entradas (limite em Parâmetros) ou, no Pix, se faltar dinheiro na data. Só entram os lançamentos já cadastrados: lance as entradas dos próximos meses (como o salário) para o resultado valer.`}
    >
      <CampoTexto rotulo="Produto" valor={sim.produto} onChange={(v) => mudar({ produto: v })} />
      <div className="linha-campos">
        <CampoValor rotulo="Valor" valor={sim.valor || null} onChange={(v) => mudar({ valor: v ?? 0 })} />
        <CampoData rotulo="Data da compra" valor={sim.data} onChange={(v) => mudar({ data: v ?? hojeDoAparelho() })} />
      </div>
      <CampoLista rotulo="Como vai pagar" valor={FORMAS[sim.forma]} opcoes={Object.values(FORMAS)}
        onChange={(v) => mudar({ forma: v === FORMAS.cartao ? "cartao" : "vista", parcelas: v === FORMAS.cartao ? Math.max(1, sim.parcelas) : 1 })} />
      {sim.forma === "cartao" && (
        <>
          <CampoNumero inteiro rotulo="Parcelas" valor={sim.parcelas} onChange={(v) => mudar({ parcelas: v ?? 1 })} />
          {parcela !== null && (
            <p className="sec" style={{ marginTop: -6 }}>
              {sim.parcelas} × {moeda(parcela ?? 0)}, a partir do mês seguinte à compra (o app confere cada um desses meses).
            </p>
          )}
        </>
      )}
      <CampoLista rotulo="Categoria (para lançar a compra)" valor={sim.categoria ?? ""} opcoes={categorias} onChange={(v) => mudar({ categoria: v })} />
      <div className="botoes">
        <button className="botao primario" disabled={calculando} onClick={verificar}>{calculando ? "Calculando…" : "Verificar"}</button>
      </div>
      {erro && <p className="aviso">{erro}</p>}

      {resposta && (
        <div className="diagnostico" style={resposta.pode
          ? { background: "#C6EFCE", color: "#006100" }
          : { background: "#FFC7CE", color: "#9C0006" }}>
          <div className="forte" style={{ fontSize: 18 }}>{resposta.pode ? "✅ Pode comprar" : "❌ Não pode comprar"}</div>
          {resposta.pode ? (
            <p style={{ margin: "6px 0 0" }}>
              Com a compra, as saídas ficam abaixo de {Math.round(limitePossoComprar(estado.parametros) * 100)}% da renda
              {sim.forma === "vista" ? ` e o saldo não fica negativo em ${formatarData(sim.data)}` : ` nos próximos ${sim.parcelas} meses`}.
            </p>
          ) : (
            <>
              <ul>{resposta.motivos.map((m, k) => <li key={k}>{m}</li>)}</ul>
              <p className="forte" style={{ margin: "6px 0 0" }}>
                {resposta.aPartirDe
                  ? `Poderá comprar a partir de ${formatarData(resposta.aPartirDe)}.`
                  : "Não encontrei uma data no próximo ano com as contas cadastradas. Confira se as entradas dos próximos meses estão lançadas."}
              </p>
            </>
          )}
        </div>
      )}
      {resposta && !resposta.pode && resposta.sugestoes.length > 0 && (
        <div className="card" style={{ marginTop: 8 }}>
          <div className="rotulo">Para comprar em {formatarData(sim.data)}, quanto a renda precisaria aumentar</div>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
            {frasesDasSugestoes(resposta, sim, limitePossoComprar(estado.parametros)).map((f, k) => <li key={k} style={{ marginBottom: 6 }}>{f}</li>)}
          </ul>
        </div>
      )}
      {resposta && observacaoVencidas(resposta) && <p className="aviso" style={{ marginTop: 8 }}>{observacaoVencidas(resposta)}</p>}
      {resposta && (
        <div className="botoes" style={{ marginTop: 8 }}>
          <button className="botao" onClick={lancar}>
            {resposta.pode ? "Lançar esta compra" : "Lançar mesmo assim"}
          </button>
          {!resposta.pode && resposta.aPartirDe && (
            <button className="botao" onClick={() => mudar({ data: resposta.aPartirDe! })}>Usar a data {formatarData(resposta.aPartirDe)}</button>
          )}
        </div>
      )}
      <Aviso texto={aviso} aoFechar={fecharAviso} />
    </Tela>
  );
}
