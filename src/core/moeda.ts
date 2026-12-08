// Campo de valor como em app de banco: só números; cada dígito entra pela direita, nos centavos.
// Digitar 1, 2, 3, 4, 5 mostra 0,01 → 0,12 → 1,23 → 12,34 → 123,45. Apagar tira o último dígito.

/** Até 999.999.999.999,99. */
export const MAX_DIGITOS = 14;

/** Valor em reais a partir do texto do campo (só os dígitos contam). Sem dígitos (ou só zeros) = null. */
export function valorDosDigitos(texto: string): number | null {
  const digitos = texto.replace(/\D/g, "").replace(/^0+/, "").slice(0, MAX_DIGITOS);
  return digitos === "" ? null : Number(digitos) / 100;
}

/** Texto do campo: "1.234,56" (sem "R$", que fica no rótulo). null = vazio. */
export function textoDoValor(valor: number | null): string {
  if (valor === null || !Number.isFinite(valor)) return "";
  const centavos = Math.round(Math.abs(valor) * 100);
  const inteiro = Math.floor(centavos / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${valor < 0 ? "-" : ""}${inteiro},${String(centavos % 100).padStart(2, "0")}`;
}
