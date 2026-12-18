import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { diasSemBackup, gerarBackup, precisaAvisarBackup } from "../backup";
import { contasDoEstado } from "../calculo";
import {
  baixasParaCsv, importarCsv, investimentosParaCsv, lancamentosParaCsv, lerCsv, lerNumero, parametrosParaCsv,
} from "../csv";
import { calcularDashboard } from "../dashboard";
import { importarDados, PARAMETROS_PADRAO } from "../importacao";

let n = 0;
const id = () => `c${++n}`;
const sem = <T extends { id: string }>(xs: T[]) => xs.map(({ id: _i, ...r }) => r);

describe("CSV", () => {
  it("lê aspas, ponto e vírgula e quebras de linha", () => {
    expect(lerCsv('﻿a;b\r\n"x;y";"di""z"\r\n"linha\nnova";\r\n')).toEqual([
      ["a", "b"], ["x;y", 'di"z'], ["linha\nnova", ""],
    ]);
  });
  it("números em pt-BR", () => {
    expect(lerNumero("1.234,56", "")).toBe(1234.56);
    expect(lerNumero("R$ 99,9", "")).toBe(99.9);
    expect(lerNumero("0.135", "")).toBe(0.135);
    expect(lerNumero("", "")).toBeNull();
  });
  it("cabeçalho desconhecido dá erro claro", () => {
    expect(() => importarCsv("x;y\n1;2")).toThrow(/não reconhecido/);
  });
});

describe("Aviso de backup (mais de 30 dias sem exportar)", () => {
  const agora = new Date("2026-12-20T10:00:00");
  it("conta a partir do último backup", () => {
    expect(diasSemBackup("2026-11-20T09:00:00", "2026-01-01T00:00:00", agora)).toBe(30);
    expect(precisaAvisarBackup("2026-11-20T09:00:00", null, agora)).toBe(false);
    expect(precisaAvisarBackup("2026-11-19T09:00:00", null, agora)).toBe(true);
  });
  it("sem backup, conta desde que os dados entraram no app", () => {
    expect(precisaAvisarBackup(null, "2026-12-01T00:00:00", agora)).toBe(false);
    expect(precisaAvisarBackup(null, "2026-11-01T00:00:00", agora)).toBe(true);
    expect(precisaAvisarBackup(null, null, agora)).toBe(false);
  });
});

const ARQUIVO = resolve(__dirname, "../../../dados.json");

describe.skipIf(!existsSync(ARQUIVO))("Ida e volta com os dados da planilha", () => {
  const { estado } = existsSync(ARQUIVO)
    ? importarDados(JSON.parse(readFileSync(ARQUIVO, "utf8")), id)
    : ({ estado: null } as never);

  it("CSV exporta e reimporta sem perda", () => {
    const l = importarCsv(lancamentosParaCsv(estado.lancamentos));
    expect(l.dados).toEqual(sem(estado.lancamentos));
    const i = importarCsv(investimentosParaCsv(estado.investimentos));
    expect(i.dados).toEqual(sem(estado.investimentos));
    const b = importarCsv(baixasParaCsv(estado.baixas));
    expect(b.dados).toEqual(estado.baixas);
    const p = importarCsv(parametrosParaCsv(estado.parametros));
    expect(p.dados).toEqual(estado.parametros);
  });

  it("backup JSON reimporta com os mesmos resultados", () => {
    estado.parametros.hojeFixo = "2026-11-17";
    const volta = importarDados(JSON.parse(JSON.stringify(gerarBackup(estado, "2026-11-20"))), id);
    expect(volta.dataAnalise).toBe("2026-11-20");
    expect(sem(volta.estado.lancamentos)).toEqual(sem(estado.lancamentos));
    const a = calcularDashboard(contasDoEstado(estado), 46346);
    const b = calcularDashboard(contasDoEstado(volta.estado), 46346);
    expect(b).toEqual(a);
  });
});

describe("Backup com orçamentos", () => {
  it("exportar e importar mantém os orçamentos; arquivo sem orçamento importa vazio", () => {
    const estado = {
      lancamentos: [], investimentos: [], baixas: [],
      parametros: { ...PARAMETROS_PADRAO },
      orcamentos: [{ id: "a", categoria: "Lazer", valor: 300, de: "2027-01", ate: null }, { id: "b", categoria: "Moradia", valor: 2000, de: "2027-01", ate: "2027-06" }],
    };
    let k = 0;
    const volta = importarDados(JSON.parse(JSON.stringify(gerarBackup(estado, null))), () => `id${++k}`);
    expect(volta.estado.orcamentos!.map(({ id: _i, ...o }) => o)).toEqual(estado.orcamentos.map(({ id: _i, ...o }) => o));
    const semOrc = importarDados(JSON.parse(JSON.stringify(gerarBackup({ ...estado, orcamentos: undefined }, null))), () => "x");
    expect(semOrc.estado.orcamentos).toEqual([]);
  });
});

describe("Investimentos com tipo e % do CDI no backup e no CSV", () => {
  const inv = { dataAporte: "2026-12-14", ativo: "Revisões do carro", tipo: "CDB (Renda fixa)", valorInvestido: 1000, rentabilidadeAA: null, pctCDI: 1.1, dataResgate: null };
  it("backup JSON mantém tipo, % do CDI e a lista de tipos", () => {
    const estado = { lancamentos: [], investimentos: [{ id: "a", ...inv }], baixas: [], parametros: { ...PARAMETROS_PADRAO, tiposInvestimento: ["CDB (Renda fixa)", "Ações"] } };
    const volta = importarDados(JSON.parse(JSON.stringify(gerarBackup(estado, null))), () => "x");
    expect(volta.estado.investimentos[0]).toMatchObject({ tipo: "CDB (Renda fixa)", pctCDI: 1.1, ativo: "Revisões do carro" });
    expect(volta.estado.parametros.tiposInvestimento).toEqual(["CDB (Renda fixa)", "Ações"]);
  });
  it("CSV de Investimentos ida e volta; CSV antigo (sem as colunas novas) ainda importa", async () => {
    const { investimentosParaCsv, importarCsv } = await import("../csv");
    const r = importarCsv(investimentosParaCsv([{ id: "a", ...inv }]));
    expect(r.tabela).toBe("investimentos");
    expect((r.dados as unknown[])[0]).toMatchObject({ tipo: "CDB (Renda fixa)", pctCDI: 1.1 });
    const antigo = "Data do aporte;Ativo;Valor investido;Rentabilidade a.a.;Data de resgate\n10/01/2026;Tesouro;100;0,12;\n";
    const r2 = importarCsv(antigo);
    expect(r2.tabela).toBe("investimentos");
    expect((r2.dados as unknown[])[0]).toMatchObject({ ativo: "Tesouro", rentabilidadeAA: 0.12 });
  });
});
