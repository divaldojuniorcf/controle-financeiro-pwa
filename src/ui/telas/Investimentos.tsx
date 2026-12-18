import { useMemo, useState } from "react";
import { novoId, useApp } from "../../app/estado";
import { formatarData } from "../../core/datas";
import { moeda, percentual } from "../../core/numeros";
import { alterarProximosAportes, ehRepeticao, FREQUENCIAS, gerarAportes, MAX_PARCELAS, proximosAportes } from "../../core/recorrencia";
import type { Investimento } from "../../core/tipos";
import { pesquisarPorNome } from "../../core/contas";
import { CampoData, CampoLista, CampoNumero, CampoPesquisa, CampoValor, CampoTexto, Card, Faixa, Folha, Tela } from "../componentes";

/** `repetir` e `vezes` só valem ao criar (aportes recorrentes: Mensal ou Semanal). */
type Rascunho = Omit<Investimento, "id"> & { id: string | null; repetir: string; vezes: number | null };

const NOVO = (): Rascunho => ({ id: null, dataAporte: null, ativo: "", valorInvestido: null, rentabilidadeAA: null, dataResgate: null, repetir: "", vezes: 1 });

/** Aportes que serão criados (1 se não repetir). */
function aportesDo(r: Rascunho): Investimento[] {
  const { id: _id, repetir, vezes, ...base } = r;
  if (!base.dataAporte) return [];
  try {
    return gerarAportes(base, ehRepeticao(repetir) ? vezes ?? 1 : 1, () => "", ehRepeticao(repetir) ? repetir : "Mensal");
  } catch {
    return [];
  }
}

function validar(r: Rascunho) {
  const e: Partial<Record<keyof Rascunho, string>> = {};
  if (!r.dataAporte) e.dataAporte = "Informe a data do aporte.";
  if (r.ativo.trim() === "") e.ativo = "Informe o ativo.";
  if (r.valorInvestido === null || r.valorInvestido <= 0) e.valorInvestido = "O valor deve ser positivo.";
  if (r.rentabilidadeAA === null) e.rentabilidadeAA = "Informe a rentabilidade ao ano.";
  if (!r.id && ehRepeticao(r.repetir) && (r.vezes === null || !Number.isInteger(r.vezes) || r.vezes < 2 || r.vezes > MAX_PARCELAS))
    e.vezes = `Informe quantas vezes, de 2 a ${MAX_PARCELAS}.`;
  const ultimo = r.id ? r.dataAporte : aportesDo(r).at(-1)?.dataAporte ?? r.dataAporte;
  if (r.dataResgate && ultimo && r.dataResgate < ultimo)
    e.dataResgate = r.id || !ehRepeticao(r.repetir) ? "O resgate não pode ser antes do aporte." : "O resgate não pode ser antes do último aporte.";
  return e;
}

const r$ = (v: number | null) => (v === null ? "" : moeda(v));

export function Investimentos() {
  const { estado, contas, alterarEstado } = useApp();
  const [editando, setEditando] = useState<Rascunho | null>(null);
  const [erros, setErros] = useState<ReturnType<typeof validar>>({});
  const r = contas.resumoInv;
  const [busca, setBusca] = useState("");
  const carteira = pesquisarPorNome(contas.investimentos, busca, (i) => i.ativo);
  // Aportes já pagos (✔ em Contas a Pagar): não mudam ao "alterar os próximos".
  const pagos = useMemo(() => new Set(contas.pagar.filter((i) => i.pago && i.origem === "Investimento").map((i) => i.ref)), [contas]);

  function salvar() {
    if (!editando) return;
    const e = validar(editando);
    setErros(e);
    if (Object.keys(e).length > 0) return;
    const { id, repetir: _r, vezes: _v, ...dados } = editando;
    if (id) {
      const original = estado.investimentos.find((i) => i.id === id)!;
      const editado = { ...dados, id };
      const proximos = proximosAportes(estado.investimentos, original, pagos);
      if (proximos.length > 0 && confirm(`Deseja alterar os próximos? ${proximos.length === 1 ? "O aporte seguinte recebe" : `Os ${proximos.length} aportes seguintes recebem`} a mesma mudança (valor, nome, rentabilidade, resgate e dia). Os já pagos (✔) não mudam.`))
        alterarEstado((s) => ({ ...s, investimentos: alterarProximosAportes(s.investimentos, original, editado, pagos).investimentos }));
      else alterarEstado((s) => ({ ...s, investimentos: s.investimentos.map((i) => (i.id === id ? editado : i)) }));
    } else {
      const novos = aportesDo(editando).map((i) => ({ ...i, id: novoId() }));
      alterarEstado((s) => ({ ...s, investimentos: [...s.investimentos, ...novos] }));
    }
    setEditando(null);
  }

  function excluir() {
    const id = editando?.id;
    if (!id || !confirm("Excluir este investimento? O aporte sai de Contas a Pagar e o rendimento sai de Contas a Receber.")) return;
    alterarEstado((s) => ({ ...s, investimentos: s.investimentos.filter((i) => i.id !== id) }));
    setEditando(null);
  }

  return (
    <Tela
      titulo="Investimentos"
      ajuda="Preencha os campos em roxo (aporte, ativo, valor, rentabilidade ao ano e data de resgate). Rendimento calculado por juros compostos (base 365 dias). Aportes futuros entram na carteira como planejados."
    >
      <div className="cards">
        <Card rotulo="Total investido (carteira)" valor={r.totalInvestido} />
        <Card rotulo="Rendimento acumulado até hoje" valor={r.rendimentoAcumulado} />
        <Card rotulo="Carteira atual (investido + rendimento)" valor={r.carteiraAtual} />
        <Card rotulo="Rendimento projetado (12 meses)" valor={r.rendimentoProjetado} />
        <Card rotulo="Total projetado em 12 meses" valor={r.totalProjetado} />
        <Card rotulo="Rentabilidade média ponderada (a.a.)" texto={percentual(r.rentabilidadeMediaPonderada)} />
      </div>

      <Faixa cor="tabela">Carteira de investimentos</Faixa>
      <div className="botoes">
        <button className="botao primario" onClick={() => { setErros({}); setEditando(NOVO()); }}>+ Novo investimento</button>
      </div>
      {contas.investimentos.length > 0 && <CampoPesquisa valor={busca} onChange={setBusca} exemplo="Ex.: tesouro, CDB" />}
      {busca.trim() !== "" && <p className="sec">{carteira.length} de {contas.investimentos.length} investimentos com "{busca.trim()}" no nome. Toque em um para editar ou excluir.</p>}
      <div className="lista">
        {contas.investimentos.length === 0 && <div className="vazia">Nenhum investimento.</div>}
        {contas.investimentos.length > 0 && carteira.length === 0 && <div className="vazia">Nenhum investimento com esse nome.</div>}
        {carteira.map((i) => (
          <button key={i.id} className="item" style={{ gridTemplateColumns: "1fr auto" }}
            onClick={() => { setErros({}); setEditando({ ...estado.investimentos.find((x) => x.id === i.id)!, repetir: "", vezes: 1 }); }}>
            <span className="forte editavel">{i.ativo}</span>
            <span className="num forte editavel">{r$(i.valorInvestido)}</span>
            <span className="sec">
              Aporte <span className="editavel">{formatarData(i.dataAporte)}</span> · <span className="editavel">{i.rentabilidadeAA === null ? "" : percentual(i.rentabilidadeAA)}</span> a.a.
              {" · "}Resgate <span className="editavel">{i.dataResgate ? formatarData(i.dataResgate) : "—"}</span>
            </span>
            <span />
            <dl className="sec" style={{ gridColumn: "1 / 3", display: "grid", gridTemplateColumns: "1fr auto", gap: "1px 8px", margin: "4px 0 0" }}>
              <dt>Dias aplicados</dt><dd className="num" style={{ margin: 0 }}>{i.diasAplicados ?? ""}</dd>
              <dt>Rendimento até hoje</dt><dd className="num" style={{ margin: 0 }}>{r$(i.rendimentoAteHoje)}</dd>
              <dt>Valor atual</dt><dd className="num" style={{ margin: 0 }}>{r$(i.valorAtual)}</dd>
              <dt>Rendimento projetado 12m</dt><dd className="num" style={{ margin: 0 }}>{r$(i.rendimentoProjetado12m)}</dd>
              <dt>Total projetado 12m</dt><dd className="num" style={{ margin: 0 }}>{r$(i.totalProjetado12m)}</dd>
              <dt>Rendimento no resgate</dt><dd className="num" style={{ margin: 0 }}>{r$(i.rendimentoNoResgate)}</dd>
            </dl>
          </button>
        ))}
      </div>

      {editando && (
        <Folha titulo={editando.id ? "Editar investimento" : "Novo investimento"} aoFechar={() => setEditando(null)}>
          <CampoData rotulo="Data do aporte" valor={editando.dataAporte} erro={erros.dataAporte} onChange={(v) => setEditando({ ...editando, dataAporte: v })} />
          <CampoTexto rotulo="Ativo" valor={editando.ativo} erro={erros.ativo} onChange={(v) => setEditando({ ...editando, ativo: v })} />
          <div className="linha-campos">
            <CampoValor rotulo="Valor investido" valor={editando.valorInvestido} erro={erros.valorInvestido} onChange={(v) => setEditando({ ...editando, valorInvestido: v })} />
            <CampoNumero rotulo="Rentabilidade a.a." sufixo="%" escala={100} valor={editando.rentabilidadeAA} erro={erros.rentabilidadeAA} onChange={(v) => setEditando({ ...editando, rentabilidadeAA: v })} />
          </div>
          {!editando.id && (
            <div className="linha-campos">
              <CampoLista rotulo="Repetir o aporte" valor={editando.repetir} opcoes={["", ...FREQUENCIAS]}
                onChange={(v) => setEditando({ ...editando, repetir: v, vezes: ehRepeticao(v) ? (editando.vezes && editando.vezes > 1 ? editando.vezes : v === "Semanal" ? 4 : 12) : 1 })} />
              {ehRepeticao(editando.repetir) && (
                <CampoNumero inteiro rotulo="Quantas vezes" valor={editando.vezes} erro={erros.vezes} onChange={(v) => setEditando({ ...editando, vezes: v })} />
              )}
            </div>
          )}
          {!editando.id && ehRepeticao(editando.repetir) && aportesDo(editando).length > 1 && (
            <p className="sec" style={{ marginTop: -6 }}>
              Serão criados {aportesDo(editando).length} aportes ({editando.ativo.trim() || "ativo"} (1/{aportesDo(editando).length}) …), de {formatarData(aportesDo(editando)[0]!.dataAporte)} a {formatarData(aportesDo(editando).at(-1)!.dataAporte)}. O resgate, se informado, é o mesmo para todos.
            </p>
          )}
          <CampoData rotulo="Data de resgate (opcional)" valor={editando.dataResgate} erro={erros.dataResgate} onChange={(v) => setEditando({ ...editando, dataResgate: v })} />
          <p className="ajuda">O aporte vira um item em Contas a Pagar na data do aporte. Com data de resgate, o rendimento vira um item em Contas a Receber.</p>
          <div className="botoes">
            <button className="botao primario" onClick={salvar}>Salvar</button>
            <button className="botao" onClick={() => setEditando(null)}>Cancelar</button>
          </div>
          {editando.id && (
            <div className="botoes"><button className="botao perigo" onClick={excluir}>Excluir investimento</button></div>
          )}
        </Folha>
      )}
    </Tela>
  );
}
