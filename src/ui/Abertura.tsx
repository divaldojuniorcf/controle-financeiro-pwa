import { useEffect, useState } from "react";

// Abertura do app (pedido da usuária), com a logo ORIGINAL dela (recortes em public/marca/, feitos por
// scripts/recortar-logo.mjs): o V é revelado como se fosse desenhado, as letras de "VÉRANO" aparecem
// uma a uma e "FINANCE" por último. Só ao abrir o app do zero, não ao voltar do segundo plano. Um toque pula.

const DURACAO_MS = 2800;
const SAIDA_MS = 450;
const BASE = import.meta.env.BASE_URL;

// Medidas na imagem original (1024 px) e a escala na tela: o V fica com 120 px de altura.
const ESCALA = 120 / 267;
const MARGEM = 3;
const LETRAS = [[223, 301], [328, 384], [416, 485], [503, 585], [612, 681], [711, 800]] as const;
const ORIGEM_X = LETRAS[0][0] - MARGEM;
const ALTURA_NOME = (692 - 567 + 1 + 2 * MARGEM) * ESCALA;
const LARGURA_NOME = (LETRAS[5][1] + MARGEM - ORIGEM_X + 1) * ESCALA;
const LARGURA_V = (629 - 395 + 1 + 2 * MARGEM) * ESCALA;
const ALTURA_V = (546 - 280 + 1 + 2 * MARGEM) * ESCALA;

let terminou = false;
const esperando: (() => void)[] = [];

/** Resolve quando a abertura sai da tela (o Face ID automático espera por isto). */
export function esperarAbertura(): Promise<void> {
  return terminou ? Promise.resolve() : new Promise((ok) => esperando.push(ok));
}

function avisarFim() {
  if (terminou) return;
  terminou = true;
  esperando.splice(0).forEach((ok) => ok());
}

export function Abertura() {
  const [fase, setFase] = useState<"mostrando" | "saindo" | "fim">("mostrando");
  const reduzido = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    const t = setTimeout(() => setFase("saindo"), reduzido ? 900 : DURACAO_MS);
    return () => clearTimeout(t);
  }, [reduzido]);

  useEffect(() => {
    if (fase !== "saindo") return;
    avisarFim();
    const t = setTimeout(() => setFase("fim"), SAIDA_MS);
    return () => clearTimeout(t);
  }, [fase]);

  if (fase === "fim") return null;
  return (
    <div
      className={`abertura${fase === "saindo" ? " saindo" : ""}${reduzido ? " sem-movimento" : ""}`}
      onPointerDown={() => setFase("saindo")}
      role="presentation"
    >
      <img className="abertura-v" src={`${BASE}marca/v-prata.png`} alt="" width={LARGURA_V} height={ALTURA_V} />
      <div className="abertura-nome" aria-label="Vérano Finance" style={{ width: LARGURA_NOME, height: ALTURA_NOME }}>
        {LETRAS.map(([a, b], k) => (
          <img
            key={k}
            src={`${BASE}marca/letra-${k + 1}.png`}
            alt=""
            style={{
              left: (a - MARGEM - ORIGEM_X) * ESCALA,
              width: (b - a + 1 + 2 * MARGEM) * ESCALA,
              height: ALTURA_NOME,
              animationDelay: `${1000 + k * 120}ms`,
            }}
          />
        ))}
      </div>
      <div className="abertura-sub">FINANCE</div>
    </div>
  );
}
