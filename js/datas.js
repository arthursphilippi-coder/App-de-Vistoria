// Datas no fuso do celular (sem tela, testável). "offsetMin" segue Date.getTimezoneOffset():
// positivo a oeste de Greenwich (Brasília = 180).
const dois = (n) => String(n).padStart(2, '0');

export function offsetTexto(offsetMin) {
  const sinal = offsetMin > 0 ? '-' : '+';
  const m = Math.abs(offsetMin);
  return `${sinal}${dois(Math.floor(m / 60))}:${dois(m % 60)}`;
}

/** Pedaços da data/hora local correspondente ao fuso informado. */
export function partesLocais(ms, offsetMin = new Date(ms).getTimezoneOffset()) {
  const d = new Date(ms - offsetMin * 60000);
  return {
    ano: String(d.getUTCFullYear()), mes: dois(d.getUTCMonth() + 1), dia: dois(d.getUTCDate()),
    hora: dois(d.getUTCHours()), minuto: dois(d.getUTCMinutes()), segundo: dois(d.getUTCSeconds()),
  };
}

/** ISO 8601 com segundos e fuso, ex.: 2026-11-26T14:32:05-03:00 */
export function isoLocal(ms, offsetMin = new Date(ms).getTimezoneOffset()) {
  const p = partesLocais(ms, offsetMin);
  return `${p.ano}-${p.mes}-${p.dia}T${p.hora}:${p.minuto}:${p.segundo}${offsetTexto(offsetMin)}`;
}
