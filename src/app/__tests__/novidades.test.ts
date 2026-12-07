import { describe, expect, it } from "vitest";
import { NOVIDADES, novidadesNaoVistas, type Novidade } from "../novidades";

const lista: Novidade[] = [
  { versao: "2027-03-01", titulo: "C", itens: ["c"] },
  { versao: "2027-02-01", titulo: "B", itens: ["b"] },
  { versao: "2027-01-01", titulo: "A", itens: ["a"] },
];

describe("Novidades", () => {
  it("mostra só o que ainda não foi visto", () => {
    expect(novidadesNaoVistas("2027-02-01", lista).map((n) => n.titulo)).toEqual(["C"]);
    expect(novidadesNaoVistas("2027-01-01", lista).map((n) => n.titulo)).toEqual(["C", "B"]);
    expect(novidadesNaoVistas("2027-03-01", lista)).toEqual([]);
  });
  it("aparelho que nunca viu: só a mais recente", () => {
    expect(novidadesNaoVistas(null, lista).map((n) => n.titulo)).toEqual(["C"]);
  });
  it("lista do app em ordem, da mais recente para a mais antiga, sem versão repetida", () => {
    const v = NOVIDADES.map((n) => n.versao);
    expect([...v].sort().reverse()).toEqual(v);
    expect(new Set(v).size).toBe(v.length);
    for (const n of NOVIDADES) expect(n.versao).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
