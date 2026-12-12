import { pesquisarLancamentos } from "../../core/contas";
import { useMemo, useState } from "react";
import { novoId, useApp } from "../../app/estado";
import { categoriasDoTipo } from "../../core/dashboard";
import { formatarData, hojeDoAparelho } from "../../core/datas";
import { moeda } from "../../core/numeros";
import { analisarCodigo } from "../../core/pagamento";
import { alterarProximas, ehRepeticao, FREQUENCIAS, gerarParcelas, MAX_PARCELAS, proximasParcelas, semMarcaDeParcela } from "../../core/recorrencia";
import type { Lancamento } from "../../core/tipos";
import type { Leitura } from "../../core/leitura";
import { LeitorCodigo } from "../LeitorCodigo";
import { CampoData, CampoLista, CampoNumero, CampoValor, CampoTexto, Folha, Tela } from "../componentes";

/** `vezes`: quantas parcelas criar (só ao lançar ou duplicar). */
type Rascunho = Omit<Lancamento, "id"> & { id: string | null; vezes: number | null };

const NOVO = (): Rascunho => ({
  id: null, dataEntrada: hojeDoAparelho(), vencimento: null, descricao: "",
  tipo: "Saída", categoria: "", valor: null, recorrente: "", codigoPagamento: "", vezes: 1,
});

/** Guarda o código só em saídas e sem espaços nas pontas; vazio some do registro. */
function semCodigoVazio<T extends { tipo: string; codigoPagamento?: string }>(l: T): T {
  const { codigoPagamento, ...resto } = l;
  const c = (codigoPagamento ?? "").trim();
  return (l.tipo === "Saída" && c ? { ...resto, codigoPagamento: c } : resto) as T;
}

/** Campo do Pix copia e cola ou da linha digitável/código de barras, com conferência na hora. */
function CampoCodigo({ valor, onChange, aoLer }: { valor: string; onChange: (v: string) => void; aoLer: (l: Leitura) => void }) {
  const c = analisarCodigo(valor);
  const [erro, setErro] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  async function colar() {
    setErro(null);
    try {
      onChange((await navigator.clipboard.readText()).trim());
    } catch {
      setErro("Não foi possível ler a área de transferência. Toque e segure no campo e escolha Colar.");
    }
  }
  return (
    <div className="campo">
      <span>Código Pix ou do boleto (opcional)</span>
      <textarea className="codigo" value={valor} onChange={(e) => onChange(e.target.value)}
        placeholder="Cole aqui o Pix copia e cola ou a linha digitável do boleto" autoComplete="off" autoCorrect="off" spellCheck={false} />
      {c && (
        <span className={c.valido === false ? "erro-campo" : "sec"}>
          {c.rotulo}
          {c.valido === true ? " · conferido ✔" : c.valido === false ? " · a conferência dos dígitos não bateu: confira se colou o código inteiro" : ""}
        </span>
      )}
      {erro && <span className="erro-campo">{erro}</span>}
      <div className="botoes">
        <button type="button" className="botao primario" onClick={() => setCamera(true)}>📷 Ler pela câmera</button>
        <button type="button" className="botao" onClick={colar}>Colar</button>
        {valor && <button type="button" className="botao" onClick={() => onChange("")}>Limpar código</button>}
      </div>
      {camera && <LeitorCodigo aoFechar={() => setCamera(false)} aoLer={(l) => { setCamera(false); aoLer(l); }} />}
      <span className="sec">A câmera lê o código de barras do boleto ou o QR Code do Pix e preenche o valor e, quando o boleto tiver, o vencimento. Em Contas a Pagar, o botão "Pagar" copia este código. Nas parcelas, o Pix se repete em todas; o código de barras do boleto fica só na primeira (cada mês tem um boleto novo).</span>
    </div>
  );
}

function validar(r: Rascunho): Partial<Record<keyof Rascunho, string>> {
  const e: Partial<Record<keyof Rascunho, string>> = {};
  if (!r.vencimento) e.vencimento = "Informe o vencimento.";
  if (r.descricao.trim() === "") e.descricao = "Informe a descrição.";
  if (r.tipo !== "Entrada" && r.tipo !== "Saída") e.tipo = "Escolha Entrada ou Saída.";
  if (r.categoria === "") e.categoria = "Escolha a categoria.";
  if (r.valor === null || r.valor <= 0) e.valor = "O valor deve ser positivo.";
  if (!r.id && ehRepeticao(r.recorrente) && (r.vezes === null || !Number.isInteger(r.vezes) || r.vezes < 2 || r.vezes > MAX_PARCELAS))
    e.vezes = `Informe quantas vezes, de 2 a ${MAX_PARCELAS}.`;
  return e;
}

/** Campos que entram na chave da baixa (seção 4.3). */
const mudaChave = (a: Lancamento, b: Rascunho) =>
  a.descricao !== b.descricao || a.vencimento !== b.vencimento || a.valor !== b.valor || a.tipo !== b.tipo;

/** "Serão criados 10 lançamentos: de 10/01/2027 a 10/10/2027." */
function resumoParcelas(r: Rascunho): string {
  if (!r.vencimento || !r.vezes || r.vezes < 2 || r.vezes > MAX_PARCELAS || !Number.isInteger(r.vezes)) return "";
  if (!ehRepeticao(r.recorrente)) return "";
  const p = gerarParcelas({ ...r, descricao: r.descricao || "x" }, r.vezes, () => "", r.recorrente);
  return `Serão criados ${r.vezes} lançamentos (${semMarcaDeParcela(r.descricao) || "conta"} (1/${r.vezes}) … (${r.vezes}/${r.vezes})): de ${formatarData(p[0]!.vencimento)} a ${formatarData(p.at(-1)!.vencimento)}.`;
}

export function Lancamentos() {
  const { estado, contas, alterarEstado } = useApp();
  const [editando, setEditando] = useState<Rascunho | null>(null);
  const [erros, setErros] = useState<ReturnType<typeof validar>>({});
  const [busca, setBusca] = useState("");
  const lista = useMemo(() => pesquisarLancamentos(estado.lancamentos, busca), [estado.lancamentos, busca]);
  const pesquisando = busca.trim() !== "";

  const baixados = useMemo(
    () => new Set([...contas.pagar, ...contas.receber].filter((i) => i.pago && i.origem === "Lançamento").map((i) => i.ref)),
    [contas],
  );

  function abrir(r: Rascunho) {
    setErros({});
    setEditando(r);
  }

  function salvar() {
    if (!editando) return;
    const r = editando;
    const e = validar(r);
    setErros(e);
    if (Object.keys(e).length > 0) return;
    const { id, vezes, ...base } = r;
    if (id) {
      const original = estado.lancamentos.find((l) => l.id === id)!;
      if (baixados.has(id) && mudaChave(original, r) &&
        !confirm("Este lançamento já tem baixa (✔). Alterar descrição, tipo, vencimento ou valor faz a baixa deixar de valer e o item volta a ficar em aberto, como na planilha. Continuar?"))
        return;
      const editada = semCodigoVazio({ ...base, id });
      // Parcela com outras depois dela: pergunta se leva a mudança para as próximas (as pagas não mudam).
      const proximas = proximasParcelas(estado.lancamentos, original, baixados);
      if (proximas.length > 0 && confirm(`Deseja alterar as próximas? ${proximas.length === 1 ? "A parcela seguinte recebe" : `As ${proximas.length} parcelas seguintes recebem`} a mesma mudança (valor, nome, categoria e dia). As já pagas (✔) não mudam.`)) {
        alterarEstado((s) => ({ ...s, lancamentos: alterarProximas(s.lancamentos, original, editada, baixados).lancamentos }));
      } else {
        alterarEstado((s) => ({ ...s, lancamentos: s.lancamentos.map((l) => (l.id === id ? editada : l)) }));
      }
    } else {
      // Novas linhas sempre no final; contas mensais entram com todas as parcelas de uma vez.
      const total = ehRepeticao(base.recorrente) ? vezes ?? 1 : 1;
      const novas = gerarParcelas(semCodigoVazio(base), total, novoId, ehRepeticao(base.recorrente) ? base.recorrente : "Mensal");
      alterarEstado((s) => ({ ...s, lancamentos: [...s.lancamentos, ...novas] }));
    }
    setEditando(null);
  }

  /** Abre um lançamento novo já preenchido com os dados deste, para mudar só o necessário. */
  function duplicar() {
    if (!editando) return;
    setErros({});
    setEditando({ ...editando, id: null, descricao: semMarcaDeParcela(editando.descricao), recorrente: "", vezes: 1 });
  }

  function excluir() {
    if (!editando?.id) return;
    const aviso = baixados.has(editando.id)
      ? "Este lançamento já tem baixa (✔). A planilha recomenda não apagar linhas já baixadas: a baixa fica sem o item. Excluir mesmo assim?"
      : "Excluir este lançamento?";
    if (!confirm(aviso)) return;
    alterarEstado((s) => ({ ...s, lancamentos: s.lancamentos.filter((l) => l.id !== editando.id) }));
    setEditando(null);
  }

  const cats = editando ? categoriasDoTipo(estado.parametros, editando.tipo) : [];

  return (
    <Tela
      titulo="Lançamentos"
      ajuda="Registre aqui todas as entradas e saídas. Novos lançamentos entram sempre no final da lista. Não reordene nem apague lançamentos depois de dar baixa em Contas a Pagar/Receber (a baixa acompanha a ordem dos lançamentos). Toque em um lançamento para editar ou duplicar. Para contas que se repetem, escolha Repetir = Mensal ou Semanal e quantas vezes: todas as parcelas são criadas na hora, com (1/10), (2/10)… no nome."
    >
      <div className="botoes">
        <button className="botao primario" onClick={() => abrir(NOVO())}>+ Novo lançamento</button>
      </div>
      <label className="campo">
        <span>Pesquisar pelo nome</span>
        <div style={{ display: "flex", gap: 8 }}>
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Ex.: aluguel, curso" autoComplete="off" enterKeyHint="search" />
          {pesquisando && <button type="button" className="botao" onClick={() => setBusca("")}>Limpar</button>}
        </div>
      </label>
      <p className="sec">{pesquisando ? `${lista.length} de ${estado.lancamentos.length} lançamentos com "${busca.trim()}" no nome. Toque em um para editar ou excluir.` : `${estado.lancamentos.length} lançamentos, na ordem da planilha.`}</p>
      <div className="lista">
        <div className="cab" style={{ gridTemplateColumns: "84px 1fr auto" }}>
          <span>Vencimento</span><span>Descrição</span><span className="num">Valor</span>
        </div>
        {lista.length === 0 && <div className="vazia">{pesquisando ? "Nenhum lançamento com esse nome." : "Nenhum lançamento."}</div>}
        {lista.map((l) => (
          <button
            key={l.id}
            className="item"
            style={{ gridTemplateColumns: "84px 1fr auto" }}
            onClick={() => abrir({ ...l, codigoPagamento: l.codigoPagamento ?? "", vezes: null })}
          >
            <span className="editavel">{formatarData(l.vencimento)}</span>
            <span className="editavel">{l.descricao}</span>
            <span className={`num editavel ${l.tipo === "Entrada" ? "pos" : ""}`}>{l.valor === null ? "" : moeda(l.valor)}</span>
            <span />
            <span className="sec" style={{ gridColumn: "2 / 4" }}>
              {l.tipo} · {l.categoria}
              {l.dataEntrada ? ` · entrada ${formatarData(l.dataEntrada)}` : ""}
              {l.recorrente ? ` · ${l.recorrente}` : ""}
              {analisarCodigo(l.codigoPagamento) ? (analisarCodigo(l.codigoPagamento)!.tipo === "pix" ? " · Pix" : " · Boleto") : ""}
              {baixados.has(l.id) ? " · ✔" : ""}
            </span>
          </button>
        ))}
      </div>

      {editando && (
        <Folha titulo={editando.id ? "Editar lançamento" : "Novo lançamento"} aoFechar={() => setEditando(null)}>
          {editando.id && baixados.has(editando.id) && (
            <p className="aviso">Este lançamento já tem baixa (✔).</p>
          )}
          <div className="linha-campos">
            <CampoData rotulo="Data de entrada" valor={editando.dataEntrada} onChange={(v) => setEditando({ ...editando, dataEntrada: v })} />
            <CampoData rotulo="Vencimento" valor={editando.vencimento} erro={erros.vencimento} onChange={(v) => setEditando({ ...editando, vencimento: v })} />
          </div>
          <CampoTexto rotulo="Descrição" valor={editando.descricao} erro={erros.descricao} onChange={(v) => setEditando({ ...editando, descricao: v })} />
          <div className="linha-campos">
            <CampoLista
              rotulo="Tipo" valor={editando.tipo} opcoes={["Entrada", "Saída"]} erro={erros.tipo}
              onChange={(v) => setEditando({ ...editando, tipo: v, categoria: categoriasDoTipo(estado.parametros, v).includes(editando.categoria) ? editando.categoria : "" })}
            />
            {editando.id ? (
              <div className="campo"><span>Repetir</span><span className="sec" style={{ minHeight: 44, display: "flex", alignItems: "center" }}>{ehRepeticao(editando.recorrente) ? `${editando.recorrente} (parcela)` : "Não"}</span></div>
            ) : (
              <CampoLista rotulo="Repetir" valor={editando.recorrente} opcoes={["", ...FREQUENCIAS]}
                onChange={(v) => setEditando({ ...editando, recorrente: v, vezes: ehRepeticao(v) ? editando.vezes && editando.vezes > 1 ? editando.vezes : v === "Semanal" ? 4 : 12 : 1 })} />
            )}
          </div>
          <CampoLista rotulo="Categoria" valor={editando.categoria} opcoes={["", ...cats]} erro={erros.categoria} onChange={(v) => setEditando({ ...editando, categoria: v })} />
          <CampoValor rotulo="Valor" valor={editando.valor} erro={erros.valor} onChange={(v) => setEditando({ ...editando, valor: v })} />
          {!editando.id && ehRepeticao(editando.recorrente) && (
            <>
              <CampoNumero inteiro rotulo="Quantas vezes (parcelas)" valor={editando.vezes} erro={erros.vezes} onChange={(v) => setEditando({ ...editando, vezes: v })} />
              <p className="sec" style={{ marginTop: -6 }}>{resumoParcelas(editando)}</p>
            </>
          )}
          {editando.tipo === "Saída" && (
            <CampoCodigo valor={editando.codigoPagamento ?? ""} onChange={(v) => setEditando({ ...editando, codigoPagamento: v })}
              aoLer={(l) => setEditando((e) => e && { ...e, codigoPagamento: l.codigo, valor: l.valor ?? e.valor, vencimento: l.vencimento ?? e.vencimento })} />
          )}
          <div className="botoes">
            <button className="botao primario" onClick={salvar}>Salvar</button>
            <button className="botao" onClick={() => setEditando(null)}>Cancelar</button>
          </div>
          {editando.id && (
            <div className="botoes">
              <button className="botao" onClick={duplicar}>Duplicar</button>
              <button className="botao perigo" onClick={excluir}>Excluir lançamento</button>
            </div>
          )}
        </Folha>
      )}
    </Tela>
  );
}
