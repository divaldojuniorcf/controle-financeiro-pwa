import { useCallback, useMemo, useState } from "react";
import { useApp } from "../../app/estado";
import { alternarBaixas } from "../../core/baixas";
import { cardsDeContas, chavesParaMarcarTudo, listaDeContas, totalDosMarcados, marcasPorDia, OPCOES_VISUALIZAR, periodoEscolhido, pesquisarItens, situacaoDoItem, TEXTOS_CONTAS, tituloDaLista, type FiltroContas, type Visualizar } from "../../core/contas";
import { edate, formatarData, hojeDoAparelho, isoParaSerial, primeiroDiaDoMes, serialParaIso } from "../../core/datas";
import { moeda } from "../../core/numeros";
import { analisarCodigo } from "../../core/pagamento";
import type { ItemConta, TipoBaixa } from "../../core/tipos";
import { Aviso, CalendarioFiltro, CampoData, CampoLista, Card, copiarTexto, Faixa, Tela } from "../componentes";

const COLUNAS = "44px 1fr auto";

/** Contas a Pagar e Contas a Receber (seções 2, 4.5 a 4.7): mesma tela, textos diferentes. */
export function Contas({ tipo }: { tipo: TipoBaixa }) {
  const { contas, ui, alterarUi, alterarEstado } = useApp();
  const t = TEXTOS_CONTAS[tipo];
  const chaveFiltro = tipo === "Pagar" ? "filtroPagar" : "filtroReceber";
  const f = ui[chaveFiltro];
  const mesEscolhido = primeiroDiaDoMes(f.mesEscolhido ? isoParaSerial(f.mesEscolhido) : contas.hoje);
  const periodoDe = f.periodoDe ? isoParaSerial(f.periodoDe) : null;
  const periodoAte = f.periodoAte ? isoParaSerial(f.periodoAte) : null;
  const filtro: FiltroContas = { dataEscolhida: f.dataEscolhida ? isoParaSerial(f.dataEscolhida) : null, visualizar: f.visualizar, mesEscolhido, periodoDe, periodoAte };
  const porPeriodo = f.visualizar === "Período";
  const periodo = periodoEscolhido(filtro, contas.hoje);
  const porMes = f.visualizar === "Mês escolhido";
  const irParaMes = (s: number) => mudarFiltro({ mesEscolhido: serialParaIso(primeiroDiaDoMes(s)) });
  const itens = tipo === "Pagar" ? contas.pagar : contas.receber;

  const [busca, setBusca] = useState("");
  const pesquisando = busca.trim() !== "";
  // Com texto na pesquisa, a lista mostra as contas com esse nome em qualquer data.
  const lista = useMemo(
    () => (pesquisando ? pesquisarItens(itens, busca) : listaDeContas(itens, filtro, contas.hoje)),
    [itens, filtro.dataEscolhida, filtro.visualizar, mesEscolhido, periodoDe, periodoAte, contas.hoje, busca, pesquisando],
  );
  const cards = cardsDeContas(itens, filtro, contas.hoje);
  const marcas = useMemo(() => marcasPorDia(itens), [itens]);
  const [aviso, setAviso] = useState<string | null>(null);
  const fecharAviso = useCallback(() => setAviso(null), []);

  const [varios, setVarios] = useState(false);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());

  const mudarFiltro = (parcial: Partial<typeof f>) => alterarUi((u) => ({ ...u, [chaveFiltro]: { ...u[chaveFiltro], ...parcial } }));

  /** Marca ✔ (ou desfaz) e grava em Baixas com a data real de hoje. */
  function alternar(sel: ItemConta[]) {
    alterarEstado((s) => ({ ...s, baixas: alternarBaixas(s.baixas, sel, tipo, hojeDoAparelho()) }));
  }

  /** "Pagar": copia o Pix ou o código do boleto para colar no app do banco. */
  async function pagar(i: ItemConta) {
    const c = analisarCodigo(i.codigoPagamento);
    if (!c) return;
    if (c.valido === false &&
      !confirm(`O ${c.tipo === "pix" ? "código Pix" : "código do boleto"} de "${i.descricao}" parece incompleto ou com erro de digitação (a conferência dos dígitos não bateu). Copiar mesmo assim?`))
      return;
    try {
      await copiarTexto(c.paraCopiar);
      setAviso(`${c.tipo === "pix" ? "Código Pix copiado" : "Código do boleto copiado"}: ${i.descricao}. Cole no app do banco e, depois de pagar, marque ✔.`);
    } catch (e) {
      setAviso((e as Error).message);
    }
  }

  const selecao = totalDosMarcados(lista, marcados);
  const paraMarcarTudo = chavesParaMarcarTudo(lista);
  const tudoMarcado = paraMarcarTudo.length > 0 && paraMarcarTudo.every((c) => marcados.has(c));

  function aplicarVarios() {
    alternar(lista.filter((i) => marcados.has(i.chave)));
    setMarcados(new Set());
    setVarios(false);
  }

  return (
    <Tela titulo={t.titulo} ajuda={`${t.ajuda} Para marcar vários de uma vez, toque em "Marcar vários".`}>
      <div>
        <CampoLista rotulo="Visualizar" valor={f.visualizar} opcoes={OPCOES_VISUALIZAR} onChange={(v) => mudarFiltro({ visualizar: v as Visualizar })} />
        {porPeriodo ? (
          <div className="linha-campos">
            <CampoData rotulo="De" amarelo valor={serialParaIso(periodo.inicio)} onChange={(v) => mudarFiltro({ periodoDe: v })} />
            <CampoData rotulo="Até" amarelo valor={serialParaIso(periodo.fim)} onChange={(v) => mudarFiltro({ periodoAte: v })} />
          </div>
        ) : porMes ? (
          <div className="campo amarelo">
            <span>Mês</span>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <button className="botao" aria-label="Mês anterior" onClick={() => irParaMes(edate(mesEscolhido, -1))}>◀</button>
              <input type="month" aria-label="Mês escolhido" style={{ flex: 1 }} value={serialParaIso(mesEscolhido).slice(0, 7)}
                onChange={(e) => e.target.value && irParaMes(isoParaSerial(`${e.target.value}-01`))} />
              <button className="botao" aria-label="Próximo mês" onClick={() => irParaMes(edate(mesEscolhido, 1))}>▶</button>
            </div>
          </div>
        ) : (
          <CalendarioFiltro rotulo="Data escolhida (vazio = mês atual)" valor={f.dataEscolhida} marcas={marcas} hoje={contas.hoje} onChange={(v) => mudarFiltro({ dataEscolhida: v })} />
        )}
      </div>

      <div className="cards">
        <Card rotulo={porMes ? "Total do mês" : "Total no período"} valor={cards.totalNoPeriodo} />
        <Card rotulo={porMes ? (tipo === "Pagar" ? "A pagar no mês (em aberto)" : "A receber no mês (em aberto)") : "Em aberto no período"} valor={cards.emAbertoNoPeriodo} />
        <Card rotulo="Total em aberto (todas as datas)" valor={cards.totalEmAberto} />
        <Card rotulo={t.emAtraso} valor={cards.emAtraso} classe={cards.emAtraso > 0 ? "neg" : ""} />
      </div>

      <label className="campo" style={{ marginTop: 12 }}>
        <span>Pesquisar pelo nome (todas as datas)</span>
        <div style={{ display: "flex", gap: 8 }}>
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Ex.: aluguel, internet" autoComplete="off" enterKeyHint="search" />
          {pesquisando && <button type="button" className="botao" onClick={() => setBusca("")}>Limpar</button>}
        </div>
      </label>
      <Faixa cor="tabela">{pesquisando ? `RESULTADOS PARA "${busca.trim().toUpperCase()}" (todas as datas)` : tituloDaLista(tipo, filtro, contas.hoje)}</Faixa>
      <div className="botoes">
        {!varios ? (
          <button className="botao" onClick={() => setVarios(true)} disabled={lista.length === 0}>Marcar vários</button>
        ) : (
          <>
            <button className="botao primario" disabled={selecao.quantidade === 0} onClick={aplicarVarios}>Aplicar ✔ ({selecao.quantidade})</button>
            <button className="botao" disabled={paraMarcarTudo.length === 0}
              onClick={() => setMarcados(tudoMarcado ? new Set() : new Set(paraMarcarTudo))}>{tudoMarcado ? "Desmarcar tudo" : "Marcar tudo"}</button>
            <button className="botao" onClick={() => { setVarios(false); setMarcados(new Set()); }}>Cancelar</button>
          </>
        )}
      </div>

      {varios && (
        <p className="sec" aria-live="polite">
          {selecao.quantidade === 0
            ? `Toque nas contas para selecionar. "Marcar tudo" seleciona as em aberto que estão na lista${pesquisando ? " (só as da pesquisa)" : ""}.`
            : <>{selecao.quantidade} {selecao.quantidade === 1 ? "selecionada" : "selecionadas"} · total <b>{moeda(selecao.total)}</b></>}
        </p>
      )}

      <div className="lista">
        <div className="cab" style={{ gridTemplateColumns: COLUNAS }}>
          <span>Marcar ✔</span><span>Descrição</span><span className="num">Valor</span>
        </div>
        {lista.length === 0 && <div className="vazia">{pesquisando ? "Nenhuma conta encontrada com esse nome" : t.vazio}</div>}
        {lista.map((i) => {
          const sel = marcados.has(i.chave);
          return (
            <div key={i.chave} className="item" style={{ gridTemplateColumns: COLUNAS, alignItems: "center" }}>
              <button
                className={`marcar${i.pago ? " feito" : ""}${sel ? " sel" : ""}`}
                aria-label={varios ? `Selecionar ${i.descricao}` : i.pago ? `Desfazer baixa de ${i.descricao}` : `Dar baixa em ${i.descricao}`}
                aria-pressed={varios ? sel : i.pago}
                onClick={() => {
                  if (varios) {
                    setMarcados((atual) => {
                      const n = new Set(atual);
                      if (n.has(i.chave)) n.delete(i.chave); else n.add(i.chave);
                      return n;
                    });
                  } else alternar([i]);
                }}
              >
                {varios ? (sel ? "●" : "○") : i.pago ? "✔" : ""}
              </button>
              <span>
                <span className="forte">{i.descricao}</span>
                <br />
                <span className="sec">
                  <span className={`etiqueta${i.pago ? " ok" : ""}`}>{situacaoDoItem(tipo, i)}</span>
                  {" "}{i.origem} · {i.categoria} · {formatarData(i.vencimento)}
                  {!i.pago && i.vencimento < contas.hoje && <span className="neg"> · em atraso</span>}
                </span>
                {tipo === "Pagar" && !i.pago && !varios && analisarCodigo(i.codigoPagamento) && (
                  <>
                    <br />
                    <button className="botao-pagar" onClick={() => pagar(i)}>
                      Pagar · copiar {analisarCodigo(i.codigoPagamento)!.tipo === "pix" ? "Pix" : "código"}
                    </button>
                  </>
                )}
              </span>
              <span className="num forte">{i.valor === null ? "" : moeda(i.valor)}</span>
            </div>
          );
        })}
      </div>
      <Aviso texto={aviso} aoFechar={fecharAviso} />
    </Tela>
  );
}
