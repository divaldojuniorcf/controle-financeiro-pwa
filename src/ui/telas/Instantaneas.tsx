import { useCallback, useEffect, useRef, useState } from "react";
import { novoId, useApp } from "../../app/estado";
import { alternarBaixas } from "../../core/baixas";
import { contasDoEstado } from "../../core/calculo";
import { categoriasDoTipo } from "../../core/dashboard";
import { formatarData, hojeDoAparelho, isoParaSerial, serialParaIso } from "../../core/datas";
import { entenderGasto, ROTULO_FORMA, type FormaPagamento } from "../../core/fala";
import { moeda } from "../../core/numeros";
import { vencimentoDaFatura } from "../../core/possoComprar";
import type { Lancamento } from "../../core/tipos";
import { Aviso, CampoLista, CampoNumero, CampoTexto, Faixa, Tela } from "../componentes";

// Reconhecimento de voz do navegador (no iPhone, o do próprio sistema; o áudio é processado pela Apple).
interface Reconhecedor {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type ClasseReconhecedor = new () => Reconhecedor;
const Reconhecimento: ClasseReconhecedor | undefined =
  (window as unknown as { SpeechRecognition?: ClasseReconhecedor; webkitSpeechRecognition?: ClasseReconhecedor }).SpeechRecognition ??
  (window as unknown as { webkitSpeechRecognition?: ClasseReconhecedor }).webkitSpeechRecognition;

const FORMAS: FormaPagamento[] = ["dinheiro", "pix", "debito", "cartao"];

interface Rascunho {
  descricao: string;
  valor: number | null;
  forma: FormaPagamento;
  categoria: string;
}

export function Instantaneas() {
  const { estado, alterarEstado } = useApp();
  const p = estado.parametros;
  const categorias = categoriasDoTipo(p, "Saída");
  const [texto, setTexto] = useState("");
  const [ouvindo, setOuvindo] = useState(false);
  const [rascunho, setRascunho] = useState<Rascunho | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const fecharAviso = useCallback(() => setAviso(null), []);
  const rec = useRef<Reconhecedor | null>(null);
  const hoje = hojeDoAparelho();

  function entender(frase: string) {
    if (!frase.trim()) return;
    const g = entenderGasto(frase, categorias);
    setRascunho({ descricao: g.descricao, valor: g.valor, forma: g.forma ?? "dinheiro", categoria: g.categoria ?? categorias[0] ?? "" });
  }

  function falar() {
    setErro(null);
    if (!Reconhecimento) return;
    if (ouvindo) {
      rec.current?.stop();
      return;
    }
    const r = new Reconhecimento();
    r.lang = "pt-BR";
    r.interimResults = true;
    r.continuous = false;
    let final = "";
    r.onresult = (e) => {
      const partes = Array.from(e.results).map((x) => x[0]?.transcript ?? "");
      final = partes.join(" ");
      setTexto(final);
    };
    r.onerror = (e) => {
      setErro(e.error === "not-allowed" || e.error === "service-not-allowed"
        ? "O microfone não foi liberado. Use o microfone do teclado (abaixo) ou libere em Ajustes do iPhone."
        : "Não entendi o áudio. Tente de novo ou digite.");
    };
    r.onend = () => {
      setOuvindo(false);
      rec.current = null;
      entender(final);
    };
    rec.current = r;
    setTexto("");
    setRascunho(null);
    setOuvindo(true);
    try {
      r.start();
    } catch {
      setOuvindo(false);
      setErro("Não foi possível usar o microfone aqui. Use o microfone do teclado (abaixo).");
    }
  }

  useEffect(() => () => rec.current?.stop(), []);

  const precisaCartao = rascunho?.forma === "cartao" && !p.cartaoVencimento;
  const vencFatura = rascunho?.forma === "cartao" && p.cartaoVencimento
    ? serialParaIso(vencimentoDaFatura(isoParaSerial(hoje), p.cartaoVencimento, p.cartaoFechamento ?? null))
    : null;

  function salvar() {
    if (!rascunho) return;
    if (!rascunho.valor || rascunho.valor <= 0) return setErro("Informe o valor.");
    if (!rascunho.descricao.trim()) return setErro("Informe a descrição.");
    if (precisaCartao) return setErro("Informe o dia de vencimento do cartão (acima).");
    const cartao = rascunho.forma === "cartao";
    const lanc: Lancamento = {
      id: novoId(),
      dataEntrada: hoje,
      vencimento: cartao ? vencFatura : hoje,
      descricao: rascunho.descricao.trim(),
      tipo: "Saída",
      categoria: rascunho.categoria,
      valor: rascunho.valor,
      recorrente: "",
      formaPagamento: rascunho.forma,
    };
    alterarEstado((s) => {
      const lancamentos = [...s.lancamentos, lanc];
      if (cartao) return { ...s, lancamentos };
      // À vista: já entra como paga (✔), como em Contas Pagas.
      const item = contasDoEstado({ ...s, lancamentos }).pagar.find((i) => i.ref === lanc.id);
      return { ...s, lancamentos, baixas: item ? alternarBaixas(s.baixas, [item], "Pagar", hoje) : s.baixas };
    });
    setAviso(cartao
      ? `Lançado na fatura do cartão que vence em ${formatarData(vencFatura)}: ${lanc.descricao}, ${moeda(lanc.valor!)}.`
      : `Salvo em Contas Pagas: ${lanc.descricao}, ${moeda(lanc.valor!)} (${ROTULO_FORMA[rascunho.forma]}).`);
    setRascunho(null);
    setTexto("");
    setErro(null);
  }

  const deHoje = estado.lancamentos.filter((l) => l.formaPagamento && l.dataEntrada === hoje);

  return (
    <Tela
      titulo="Contas instantâneas"
      ajuda={"Fale o que gastou, por exemplo: \"abasteci 50 reais no dinheiro, coloque na categoria transporte\". Confira e salve: à vista entra direto em Contas Pagas; no cartão, entra na fatura."}
    >
      {Reconhecimento && (
        <div className="botoes">
          <button className={`botao microfone${ouvindo ? " ouvindo" : ""}`} onClick={falar}>
            {ouvindo ? "● Ouvindo… toque para parar" : "🎤 Toque e fale"}
          </button>
        </div>
      )}
      <label className="campo">
        <span>{Reconhecimento ? "Ou digite / use o microfone do teclado" : "Toque no campo e use o microfone 🎤 do teclado para falar"}</span>
        <textarea className="codigo" style={{ fontFamily: "inherit", fontSize: 16 }} value={texto} onChange={(e) => setTexto(e.target.value)}
          placeholder="abasteci 50 reais no dinheiro, categoria transporte" />
      </label>
      <div className="botoes">
        <button className="botao" disabled={!texto.trim()} onClick={() => entender(texto)}>Entender</button>
      </div>
      {erro && <p className="aviso">{erro}</p>}

      {rascunho && (
        <div className="card" style={{ margin: "8px 0 16px" }}>
          <div className="rotulo">Confira antes de salvar</div>
          <CampoTexto rotulo="Descrição" valor={rascunho.descricao} onChange={(v) => setRascunho({ ...rascunho, descricao: v })} />
          <div className="linha-campos">
            <CampoNumero rotulo="Valor" sufixo="R$" valor={rascunho.valor} onChange={(v) => setRascunho({ ...rascunho, valor: v })} />
            <CampoLista rotulo="Pagamento" valor={ROTULO_FORMA[rascunho.forma]} opcoes={FORMAS.map((f) => ROTULO_FORMA[f])}
              onChange={(v) => setRascunho({ ...rascunho, forma: FORMAS.find((f) => ROTULO_FORMA[f] === v) ?? "dinheiro" })} />
          </div>
          <CampoLista rotulo="Categoria" valor={rascunho.categoria} opcoes={categorias} onChange={(v) => setRascunho({ ...rascunho, categoria: v })} />
          {precisaCartao && (
            <div className="aviso">
              Para lançar na fatura, informe os dias do seu cartão (ficam salvos em Parâmetros):
              <div className="linha-campos" style={{ marginTop: 8 }}>
                <CampoNumero rotulo="Dia do vencimento" valor={p.cartaoVencimento ?? null}
                  onChange={(v) => alterarEstado((s) => ({ ...s, parametros: { ...s.parametros, cartaoVencimento: v && v >= 1 && v <= 31 ? Math.trunc(v) : null } }))} />
                <CampoNumero rotulo="Dia do fechamento" valor={p.cartaoFechamento ?? null}
                  onChange={(v) => alterarEstado((s) => ({ ...s, parametros: { ...s.parametros, cartaoFechamento: v && v >= 1 && v <= 31 ? Math.trunc(v) : null } }))} />
              </div>
            </div>
          )}
          <p className="sec">
            {rascunho.forma === "cartao"
              ? vencFatura ? `Entra na fatura que vence em ${formatarData(vencFatura)} (em aberto em Contas a Pagar).` : ""
              : `Entra como paga hoje (${formatarData(hoje)}) em Contas Pagas.`}
          </p>
          <div className="botoes">
            <button className="botao primario" onClick={salvar}>Salvar</button>
            <button className="botao" onClick={() => setRascunho(null)}>Cancelar</button>
          </div>
        </div>
      )}

      <Faixa cor="tabela">LANÇADAS HOJE</Faixa>
      <div className="lista">
        {deHoje.length === 0 && <div className="vazia">Nenhuma conta instantânea hoje.</div>}
        {deHoje.map((l) => (
          <div key={l.id} className="item" style={{ gridTemplateColumns: "1fr auto" }}>
            <span>
              <span className="forte">{l.descricao}</span>
              <br />
              <span className="sec">{l.categoria} · {ROTULO_FORMA[l.formaPagamento!]}{l.formaPagamento === "cartao" ? ` · fatura ${formatarData(l.vencimento)}` : " · paga ✔"}</span>
            </span>
            <span className="num forte">{l.valor === null ? "" : moeda(l.valor)}</span>
          </div>
        ))}
      </div>
      <Aviso texto={aviso} aoFechar={fecharAviso} />
    </Tela>
  );
}
