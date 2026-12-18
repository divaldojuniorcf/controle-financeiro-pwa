import { useState } from "react";
import { novoId, useApp } from "../../app/estado";
import { calcularDashboard, categoriasDoTipo } from "../../core/dashboard";
import { edate, isoParaSerial, primeiroDiaDoMes, serialParaIso } from "../../core/datas";
import { moeda } from "../../core/numeros";
import {
  avaliarOrcamentos, fraseDaLinha, mesCurto, mesDoSerial, resumoDoOrcamento, textoDoPeriodo, validarOrcamento,
  type LinhaOrcamento, type Orcamento as TOrcamento,
} from "../../core/orcamento";
import { pesquisarPorNome } from "../../core/contas";
import { CampoLista, CampoPesquisa, CampoValor, Card, Faixa, Folha, Tela } from "../componentes";

type Rascunho = Omit<TOrcamento, "id"> & { id: string | null };

const COR: Record<LinhaOrcamento["situacao"], string> = { estourado: "var(--negativo)", atencao: "#c98a00", dentro: "var(--positivo)" };

/** Barra de quanto do orçamento já foi usado (passa de 100% em vermelho). */
function Barra({ l }: { l: LinhaOrcamento }) {
  return (
    <div style={{ height: 8, borderRadius: 4, background: "#e6e7e8", overflow: "hidden", margin: "6px 0 4px" }}>
      <div style={{ width: `${Math.min(100, l.uso * 100)}%`, height: "100%", background: COR[l.situacao] }} />
    </div>
  );
}

export function Orcamento() {
  const { estado, contas, alterarEstado } = useApp();
  const orcamentos = estado.orcamentos ?? [];
  const categorias = categoriasDoTipo(estado.parametros, "Saída");
  const [mes, setMes] = useState(() => primeiroDiaDoMes(contas.hoje));
  const [editando, setEditando] = useState<Rascunho | null>(null);
  const [erros, setErros] = useState<ReturnType<typeof validarOrcamento>>({});
  const [busca, setBusca] = useState("");
  const cadastrados = pesquisarPorNome(orcamentos, busca, (o) => o.categoria);

  const linhas = avaliarOrcamentos(orcamentos, contas.pagar, mes);
  const saldoMes = calcularDashboard(contas, mes).saldoMes;
  const totalOrcado = linhas.reduce((s, l) => s + l.orcado, 0);
  const totalGasto = linhas.reduce((s, l) => s + l.gasto, 0);

  function novo() {
    setErros({});
    setEditando({ id: null, categoria: "", valor: 0, de: mesDoSerial(mes), ate: null });
  }

  function salvar() {
    if (!editando) return;
    const { id, ...dados } = editando;
    const e = validarOrcamento(dados);
    setErros(e);
    if (Object.keys(e).length) return;
    alterarEstado((s) => {
      const lista = s.orcamentos ?? [];
      return {
        ...s,
        orcamentos: id ? lista.map((o) => (o.id === id ? { id, ...dados } : o)) : [...lista, { id: novoId(), ...dados }],
      };
    });
    setEditando(null);
  }

  function excluir() {
    if (!editando?.id || !confirm(`Excluir o orçamento de ${editando.categoria}?`)) return;
    alterarEstado((s) => ({ ...s, orcamentos: (s.orcamentos ?? []).filter((o) => o.id !== editando.id) }));
    setEditando(null);
  }

  return (
    <Tela
      titulo="Orçamento"
      ajuda="Defina quanto quer gastar por mês em cada categoria. O gasto conta tudo o que vence no mês (pago ou em aberto). A partir de 80% aparece um aviso; acima de 100%, o orçamento está estourado. O Dashboard mostra o resultado do mês analisado."
    >
      <div className="campo amarelo">
        <span>Mês</span>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button className="botao" aria-label="Mês anterior" onClick={() => setMes(edate(mes, -1))}>◀</button>
          <input type="month" aria-label="Mês do orçamento" style={{ flex: 1 }} value={serialParaIso(mes).slice(0, 7)}
            onChange={(e) => e.target.value && setMes(isoParaSerial(`${e.target.value}-01`))} />
          <button className="botao" aria-label="Próximo mês" onClick={() => setMes(edate(mes, 1))}>▶</button>
        </div>
      </div>

      {linhas.length === 0 ? (
        <p className="ajuda">Nenhum orçamento vale em {mesCurto(mesDoSerial(mes))}. Sem orçamento, o Dashboard funciona normalmente.</p>
      ) : (
        <>
          <div className="cards">
            <Card rotulo="Orçado no mês" valor={totalOrcado} />
            <Card rotulo="Gasto nessas categorias" valor={totalGasto} classe={totalGasto > totalOrcado ? "neg" : ""} />
          </div>
          <p className="forte" style={{ margin: "10px 0" }}>{resumoDoOrcamento(linhas, saldoMes)}</p>
          <div className="lista">
            {linhas.map((l) => (
              <div key={l.categoria} className="item" style={{ gridTemplateColumns: "1fr" }}>
                <span style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span className="forte">{l.categoria}</span>
                  <span className="num" style={{ color: COR[l.situacao], fontWeight: 700 }}>{moeda(l.gasto)} / {moeda(l.orcado)}</span>
                </span>
                <Barra l={l} />
                <span className="sec">{fraseDaLinha(l)}</span>
              </div>
            ))}
          </div>
        </>
      )}

      <Faixa cor="tabela">ORÇAMENTOS CADASTRADOS</Faixa>
      <div className="botoes">
        <button className="botao primario" onClick={novo}>+ Novo orçamento</button>
      </div>
      {orcamentos.length > 0 && <CampoPesquisa valor={busca} onChange={setBusca} exemplo="Ex.: alimentação, lazer" />}
      <div className="lista">
        {orcamentos.length === 0 && <div className="vazia">Nenhum orçamento. Toque em "+ Novo orçamento".</div>}
        {orcamentos.length > 0 && cadastrados.length === 0 && <div className="vazia">Nenhum orçamento com esse nome.</div>}
        {cadastrados.map((o) => (
          <button key={o.id} className="item" style={{ gridTemplateColumns: "1fr auto" }} onClick={() => { setErros({}); setEditando({ ...o }); }}>
            <span>
              <span className="forte">{o.categoria}</span>
              <br />
              <span className="sec">{textoDoPeriodo(o)}</span>
            </span>
            <span className="num editavel">{moeda(o.valor)}/mês</span>
          </button>
        ))}
      </div>
      {orcamentos.length > 1 && (
        <p className="sec">Se dois orçamentos da mesma categoria valerem no mesmo mês, vale o cadastrado por último (útil para um mês diferente).</p>
      )}

      {editando && (
        <Folha titulo={editando.id ? "Editar orçamento" : "Novo orçamento"} aoFechar={() => setEditando(null)}>
          <CampoLista rotulo="Categoria (saída)" valor={editando.categoria} opcoes={["", ...categorias]} erro={erros.categoria}
            onChange={(v) => setEditando({ ...editando, categoria: v })} />
          <CampoValor rotulo="Valor por mês" valor={editando.valor || null} erro={erros.valor}
            onChange={(v) => setEditando({ ...editando, valor: v ?? 0 })} />
          <div className="linha-campos">
            <label className="campo">
              <span>De (mês)</span>
              <input type="month" value={editando.de} onChange={(e) => setEditando({ ...editando, de: e.target.value })} />
              {erros.de && <span className="erro-campo">{erros.de}</span>}
            </label>
            <label className="campo">
              <span>Até (mês)</span>
              <input type="month" value={editando.ate ?? ""} disabled={editando.ate === null}
                onChange={(e) => setEditando({ ...editando, ate: e.target.value || editando.de })} />
              {erros.ate && <span className="erro-campo">{erros.ate}</span>}
            </label>
          </div>
          <label className="campo" style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" style={{ width: 22, minHeight: 22 }} checked={editando.ate === null}
              onChange={(e) => setEditando({ ...editando, ate: e.target.checked ? null : editando.de })} />
            <span>Sem data para acabar (vale todo mês a partir do início)</span>
          </label>
          <div className="botoes">
            <button className="botao primario" onClick={salvar}>Salvar</button>
            <button className="botao" onClick={() => setEditando(null)}>Cancelar</button>
          </div>
          {editando.id && (
            <div className="botoes">
              <button className="botao perigo" onClick={excluir}>Excluir orçamento</button>
            </div>
          )}
        </Folha>
      )}
    </Tela>
  );
}
