// Regras do cadastro da vistoria (sem tela, testável). Campo sem dado fica null.
import { textoCarimbo } from './carimbo.js';
import { TIPOS_DOCUMENTO } from './config.js';

/** Aceita "85,5", "85.5", "1.200", "1.234,5" e "120 m²". */
export function lerArea(texto) {
  let t = String(texto ?? '').trim().replace(/\s*m[²2]$/i, '');
  if (!t) return { valor: null, aviso: null };
  if (t.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  const n = /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
  if (!(n > 0)) return { valor: null, aviso: 'Área inválida: digite só o número em m² (ex.: 85,5) ou deixe em branco.' };
  return { valor: n, aviso: null };
}

export function nomeAutomatico(ms) {
  return `Vistoria ${textoCarimbo(ms)}`;
}

/** campos: textos digitados. Retorna { dados, avisos }. */
export function dadosDoFormulario(campos, ms) {
  const limpo = (x) => String(x ?? '').trim() || null;
  const area = lerArea(campos.area);
  return {
    dados: {
      nome: limpo(campos.nome) || nomeAutomatico(ms),
      endereco: limpo(campos.endereco),
      cliente: limpo(campos.cliente),
      areaM2: area.valor,
      tipoDocumento: TIPOS_DOCUMENTO.some(([valor]) => valor === campos.tipoDocumento) ? campos.tipoDocumento : null,
      responsavel: limpo(campos.responsavel),
    },
    avisos: area.aviso ? [area.aviso] : [],
  };
}
