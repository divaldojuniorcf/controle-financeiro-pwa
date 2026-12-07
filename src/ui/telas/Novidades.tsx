import type { Novidade } from "../../app/novidades";

/** Primeira abertura depois de uma atualização: o que mudou no app. */
export function TelaNovidades({ novidades, aoFechar }: { novidades: Novidade[]; aoFechar: () => void }) {
  return (
    <main className="boas-vindas">
      <h1 className="titulo-tela grande">Novidades no seu app</h1>
      <p className="ajuda">O app foi atualizado. Veja o que mudou:</p>
      {novidades.map((n) => (
        <section key={n.versao} className="card" style={{ marginBottom: 12 }}>
          <div className="forte" style={{ color: "var(--titulo)", fontSize: 16 }}>{n.titulo}</div>
          <div className="sec">{n.versao.split("-").reverse().join("/")}</div>
          <ul className="passos" style={{ listStyle: "disc" }}>
            {n.itens.map((item, k) => <li key={k}>{item}</li>)}
          </ul>
        </section>
      ))}
      <div className="botoes">
        <button className="botao primario" onClick={aoFechar} autoFocus>Entendi</button>
      </div>
    </main>
  );
}
