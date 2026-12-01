// Monta o plano de exportação (nomes, textos, avisos). SEM acesso a tela/banco — fácil de testar.
import { isoLocal } from './datas.js';
import { nomeAutomatico } from './cadastro.js';
import { TIPOS_DOCUMENTO } from './config.js';

export function numero(n, digitos) {
  return String(n).padStart(digitos, '0');
}

export function digitosNecessarios(total, minimo) {
  return Math.max(minimo, String(total).length);
}

export function slug(texto) {
  const s = String(texto || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return s || 'vistoria';
}

const dois = (n) => String(n).padStart(2, '0');

export function formatarDataHora(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '(data desconhecida)';
  return `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()} ${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

export function dataParaNome(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}

// Excel trata texto que começa com = + - @ como FÓRMULA. Colocamos um apóstrofo na frente
// para ele ser lido como texto (o apóstrofo aparece na célula; é o preço da segurança).
export function csvCampo(valor) {
  let t = String(valor ?? '').replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
  return /[";]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

export function extensaoPorTipo(tipo) {
  const t = String(tipo || '').toLowerCase();
  if (t === 'image/png') return 'png';
  if (t === 'image/webp') return 'webp';
  if (t === 'image/heic' || t === 'image/heif') return 'heic';
  return 'jpg';
}

/** Exportada = exportou depois da última alteração (foto nova, descrição, ordem, apagar). */
export function estaExportada(v) {
  return Boolean(v && v.ultimaExportacao && v.ultimaExportacao >= (v.alteradaEm || 0));
}

/**
 * vistoria: { nome, endereco, criadaEm }
 * fotos: [{ ordem, criadaEm, descricao }]  (qualquer ordem; ordenamos por "ordem")
 * Retorna { nomeZip, itens: [{ numero, arquivo, indiceOriginal }], txt, csv, avisos }
 * A numeração é SEMPRE refeita 1..N em sequência (sem buracos, mesmo após apagar fotos).
 */
export function montarPlano(vistoria, fotos, ajustes, agora = Date.now()) {
  const avisos = [];
  if (!vistoria) throw new Error('Vistoria não encontrada.');
  if (!Array.isArray(fotos) || fotos.length === 0) {
    throw new Error('Esta vistoria ainda não tem fotos para exportar.');
  }
  const ordenadas = fotos
    .map((f, i) => ({ f, i }))
    .sort((a, b) => (a.f.ordem - b.f.ordem) || (a.i - b.i));
  const dig = digitosNecessarios(ordenadas.length, ajustes.digitosNumeracao);

  const itens = ordenadas.map(({ f, i }, pos) => ({
    numero: pos + 1,
    arquivo: `${numero(pos + 1, dig)}.${extensaoPorTipo(f.tipo)}`,
    indiceOriginal: i,
    criadaEm: f.criadaEm,
    descricao: (f.descricao || '').trim(),
  }));

  const semDesc = itens.filter((it) => !it.descricao).map((it) => it.numero);
  if (semDesc.length) {
    avisos.push(`${semDesc.length} foto(s) sem descrição: ${semDesc.slice(0, 15).join(', ')}${semDesc.length > 15 ? '…' : ''}.`);
  }

  const naoJpeg = itens.filter((it) => !it.arquivo.endsWith('.jpg')).map((it) => it.numero);
  if (naoJpeg.length) {
    avisos.push(`${naoJpeg.length} foto(s) não estão em JPEG (guardadas como vieram da câmera): ${naoJpeg.slice(0, 15).join(', ')}.`);
  }

  const cabecalho = [
    `Vistoria: ${vistoria.nome || '(sem nome)'}`,
    `Endereço/local: ${vistoria.endereco || '(não informado)'}`,
    `Exportado em: ${formatarDataHora(agora)}`,
    `Total de fotos: ${itens.length}`,
    '',
  ];
  const txt = [
    ...cabecalho,
    ...itens.flatMap((it) => [
      `Foto ${numero(it.numero, dig)} (${it.arquivo}) — ${formatarDataHora(it.criadaEm)}`,
      `Descrição: ${it.descricao || '(sem descrição)'}`,
      '',
    ]),
  ].join('\r\n');

  const csv = '﻿' + [
    'numero;arquivo;data_hora;descricao',
    ...itens.map((it) => [numero(it.numero, dig), it.arquivo, formatarDataHora(it.criadaEm), it.descricao].map(csvCampo).join(';')),
  ].join('\r\n') + '\r\n';

  return {
    nomeZip: `vistoria_${slug(vistoria.nome)}_${dataParaNome(agora)}.zip`,
    itens,
    txt,
    csv,
    avisos,
  };
}

/**
 * vistoria.json (formato 1.0, ver contratos/vistoria.schema.json). Número e nome do arquivo
 * vêm do "plano", para bater com as fotos do ZIP. Campo sem dado fica null.
 */
export function montarJson(vistoria, fotos, plano, agora, versaoApp) {
  const limpo = (x) => String(x ?? '').trim() || null;
  const dados = {
    versao_formato: '1.0',
    gerado_em: isoLocal(agora),
    app: { nome: 'vistoria-app', versao: versaoApp },
    vistoria: {
      id: String(vistoria.id),
      nome: limpo(vistoria.nome) || nomeAutomatico(vistoria.criadaEm),
      criada_em: isoLocal(vistoria.criadaEm),
      cliente: limpo(vistoria.cliente),
      endereco: limpo(vistoria.endereco),
      area_m2: vistoria.areaM2 > 0 ? Number(vistoria.areaM2) : null,
      tipo_documento: TIPOS_DOCUMENTO.some(([valor]) => valor === vistoria.tipoDocumento) ? vistoria.tipoDocumento : null,
      responsavel: limpo(vistoria.responsavel),
    },
    fotos: plano.itens.map((it) => {
      const f = fotos[it.indiceOriginal];
      return {
        numero: it.numero,
        arquivo: it.arquivo,
        capturada_em: isoLocal(f.criadaEm),
        carimbo_aplicado: f.carimbada === true,
        gps: null,
        local: null,
        descricao: it.descricao,
        audio: null,
      };
    }),
  };
  return JSON.stringify(dados, null, 2);
}
