import { describe, expect, it } from "vitest";
import { isoParaSerial } from "../datas";
import { gerarLembretes, horarioDoLembrete } from "../lembretes";
import type { ItemConta } from "../tipos";

let n = 0;
function item(descricao: string, venc: string, pago = false, valor = 100): ItemConta {
  return {
    pago, origem: "Lançamento", descricao, categoria: "X", vencimento: isoParaSerial(venc),
    valor, chave: `k${++n}`, indice: n, ref: `r${n}`,
  };
}

const h = (a: number, m: number, d: number, hora: number) => new Date(a, m - 1, d, hora, 0).getTime();

describe("Lembretes de vencimento", () => {
  const agora = new Date(2026, 10, 17, 16, 0); // 17/11/2026 16h (horário do aparelho)

  it("véspera às 15h, inclusive na virada do mês", () => {
    expect(new Date(horarioDoLembrete(isoParaSerial("2026-11-20")))).toEqual(new Date(2026, 10, 19, 15, 0));
    expect(new Date(horarioDoLembrete(isoParaSerial("2026-12-01")))).toEqual(new Date(2026, 10, 30, 15, 0));
    expect(new Date(horarioDoLembrete(isoParaSerial("2027-01-01")))).toEqual(new Date(2026, 11, 31, 15, 0));
  });

  it("dois avisos por dia de vencimento: 15h da véspera e 8h do próprio dia, a pagar e a receber juntos, sem valores", () => {
    const l = gerarLembretes(
      [item("Aluguel apartamento", "2026-11-20", false, 1800), item("Internet", "2026-11-20"), item("Luz", "2026-11-25")],
      [item("Salário", "2026-11-20", false, 6500)],
      agora,
    );
    expect(l.map((x) => x.dia)).toEqual(["2026-11-20", "2026-11-25"]);
    expect(l[0]).toEqual({
      dia: "2026-11-20",
      horarios: [h(2026, 11, 19, 15), h(2026, 11, 20, 8)],
      titulo: "Vencem amanhã (20/11)",
      corpo: "A pagar: Aluguel apartamento, Internet\nA receber: Salário",
    });
    expect(l.map((x) => x.corpo).join()).not.toMatch(/\d{3}|R\$/);
  });

  it("conta de amanhã com o aviso da véspera já passado: fica só o das 8h", () => {
    const l = gerarLembretes([item("Amanhã", "2026-11-18")], [], agora);
    expect(l).toEqual([expect.objectContaining({ dia: "2026-11-18", horarios: [h(2026, 11, 18, 8)] })]);
  });

  it("ignora contas pagas e dias cujos avisos já passaram", () => {
    const l = gerarLembretes([item("Paga", "2026-11-22", true), item("Hoje", "2026-11-17")], [], agora);
    expect(l).toEqual([]);
  });

  it("depois do pagamento, o dia sem contas em aberto some", () => {
    expect(gerarLembretes([item("Luz", "2026-11-25")], [], agora)).toHaveLength(1);
    expect(gerarLembretes([item("Luz", "2026-11-25", true)], [], agora)).toHaveLength(0);
  });
});
