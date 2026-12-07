import { describe, expect, it } from "vitest";
import { NOVIDADES, novidadesNaoVistas, type Novidade } from "../novidades";

const lista: Novidade[] = [
  { versao: "2027-03-01", titulo: "C", itens: ["c"] },
  { versao: "2027-02-01", titulo: "B", itens: ["b"] },
  { versao: "2027-01-01", titulo: "A", itens: ["a"] },
];
const t = (vista: string | null, liberada: string | null) => novidadesNaoVistas(vista, liberada, lista).map((n) => n.titulo);

describe("Novidades", () => {
  it("só aparecem depois de liberadas pelo dono", () => {
    expect(t("2027-01-01", null)).toEqual([]);
    expect(t("2027-01-01", "2027-02-01")).toEqual(["B"]); // C ainda não liberada
    expect(t("2027-01-01", "2027-03-01")).toEqual(["C", "B"]);
  });
  it("não repete o que já foi visto", () => {
    expect(t("2027-03-01", "2027-03-01")).toEqual([]);
    expect(t("2027-02-01", "2027-03-01")).toEqual(["C"]);
  });
  it("aparelho que nunca viu: só a mais recente liberada", () => {
    expect(t(null, "2027-02-01")).toEqual(["B"]);
  });
  it("lista do app em ordem, da mais recente para a mais antiga, sem versão repetida", () => {
    const v = NOVIDADES.map((n) => n.versao);
    expect([...v].sort().reverse()).toEqual(v);
    expect(new Set(v).size).toBe(v.length);
    for (const n of NOVIDADES) expect(n.versao).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
