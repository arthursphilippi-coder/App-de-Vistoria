// Redução da foto (economiza espaço E memória do celular).
// Ponto crítico: uma foto de câmera moderna (48–200 MP) vira centenas de MB se for decodificada
// inteira. Por isso lemos o tamanho no cabeçalho do JPEG e pedimos ao navegador para já
// decodificar REDUZIDA. As funções de leitura/cálculo são puras e testáveis.
import { textoCarimbo, desenharCarimbo } from './carimbo.js';
import { inserirExif } from './exif.js';

export function calcularTamanho(largura, altura, ladoMaximo) {
  if (!(largura > 0) || !(altura > 0)) throw new Error('Tamanho de imagem inválido.');
  const maior = Math.max(largura, altura);
  if (maior <= ladoMaximo) return { largura, altura, reduziu: false };
  const f = ladoMaximo / maior;
  return { largura: Math.round(largura * f), altura: Math.round(altura * f), reduziu: true };
}

// ---- leitura do cabeçalho JPEG (tamanho e orientação EXIF) ----
function lerOrientacaoExif(b, ini, fim) {
  if (ini + 8 > fim) return 0;
  const peq = b[ini] === 0x49 && b[ini + 1] === 0x49;          // "II" = little-endian
  const grande = b[ini] === 0x4d && b[ini + 1] === 0x4d;       // "MM" = big-endian
  if (!peq && !grande) return 0;
  const u16 = (p) => (peq ? b[p] | (b[p + 1] << 8) : (b[p] << 8) | b[p + 1]);
  const u32 = (p) => (peq
    ? (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0
    : ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0);
  if (u16(ini + 2) !== 42) return 0;
  const ifd = ini + u32(ini + 4);
  if (ifd + 2 > fim) return 0;
  const n = u16(ifd);
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + k * 12;
    if (e + 12 > fim) return 0;
    if (u16(e) === 0x0112) { const v = u16(e + 8); return v >= 1 && v <= 8 ? v : 0; }
  }
  return 0;
}

/** bytes = início do arquivo JPEG. Retorna { largura, altura, orientacao } (tamanho SEM girar) ou null. */
export function lerCabecalhoJpeg(b) {
  if (!b || b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2, largura = 0, altura = 0, orientacao = 1;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    if (m === 0xd9 || m === 0xda) break;
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2) return null;
    if (m === 0xe1 && len >= 8 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) {
      orientacao = lerOrientacaoExif(b, i + 10, Math.min(i + 2 + len, b.length)) || orientacao;
    }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      if (i + 9 > b.length) return null;
      altura = (b[i + 5] << 8) | b[i + 6];
      largura = (b[i + 7] << 8) | b[i + 8];
    }
    i += 2 + len;
  }
  return largura > 0 && altura > 0 ? { largura, altura, orientacao } : null;
}

/** Tamanho final (já girado pela orientação) que queremos, limitado a ladoMaximo. */
export function tamanhoAlvo(cab, ladoMaximo) {
  const gira = cab.orientacao >= 5;                              // 5–8 = foto de lado (retrato)
  const l = gira ? cab.altura : cab.largura;
  const a = gira ? cab.largura : cab.altura;
  return calcularTamanho(l, a, ladoMaximo);
}

// ---- decodificação ----
async function abrirImagemCompleta(arquivo) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(arquivo, { imageOrientation: 'from-image' }); } catch { /* tenta o outro jeito */ }
  }
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}

/** Tenta decodificar já reduzida (pouca memória). Se algo não bater, devolve null. */
async function abrirImagemReduzida(arquivo, ladoMaximo) {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    const cab = lerCabecalhoJpeg(new Uint8Array(await arquivo.slice(0, 262144).arrayBuffer()));
    if (!cab) return null;
    const alvo = tamanhoAlvo(cab, ladoMaximo);
    if (!alvo.reduziu) return null;                              // já é pequena: caminho normal
    const bmp = await createImageBitmap(arquivo, {
      imageOrientation: 'from-image', resizeWidth: alvo.largura, resizeHeight: alvo.altura, resizeQuality: 'high',
    });
    // conferência: se o navegador entendeu a orientação diferente, o formato não bate -> descarta
    const esperado = alvo.largura / alvo.altura, obtido = bmp.width / bmp.height;
    if (Math.abs(esperado - obtido) / esperado > 0.02) { bmp.close(); return null; }
    return bmp;
  } catch { return null; }
}

function paraBlob(canvas, qualidade) {
  return new Promise((ok, erro) => canvas.toBlob((b) => (b ? ok(b) : erro(new Error('Falha ao gerar JPEG'))), 'image/jpeg', qualidade));
}

async function desenhar(img, lado, qualidade, carimbo = null) {
  const larg = img.videoWidth || img.width, alt = img.videoHeight || img.height;   // vídeo ou imagem
  const t = calcularTamanho(larg, alt, lado);
  const c = document.createElement('canvas');
  c.width = t.largura; c.height = t.altura;
  try {
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, t.largura, t.altura);
    if (carimbo) desenharCarimbo(ctx, t.largura, t.altura, carimbo);
    return await paraBlob(c, qualidade);
  } finally { c.width = 0; c.height = 0; }                       // devolve a memória do canvas na hora
}

/** Devolve a data aos dados internos do JPEG. Se faltar memória para isso, fica o JPEG sem ela. */
async function comData(blob, quando) {
  try {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const novo = inserirExif(bytes, quando);
    return novo === bytes ? blob : new Blob([novo], { type: 'image/jpeg' });
  } catch { return blob; }
}

/** Foto principal (com carimbo, se ligado, e EXIF) e miniatura (sem carimbo). */
async function gerar(img, ajustes, quando) {
  const carimbada = ajustes.carimbo !== false;
  const principal = await desenhar(img, ajustes.ladoMaximoPx, ajustes.qualidadeJpeg / 100, carimbada ? textoCarimbo(quando) : null);
  const blob = await comData(principal, quando);
  let miniatura = null;
  try { miniatura = await desenhar(img, 240, 0.7); } catch { /* sem prévia, mas a foto está salva */ }
  return { blob, miniatura, carimbada };
}

/** Retorna { blob, miniatura, carimbada, aviso? }. Se não conseguir reduzir, guarda a original (uma vez só) e avisa. */
export async function prepararFoto(arquivo, ajustes, quando = Date.now()) {
  let img;
  try {
    img = (await abrirImagemReduzida(arquivo, ajustes.ladoMaximoPx)) || (await abrirImagemCompleta(arquivo));
    return await gerar(img, ajustes, quando);
  } catch {
    const semCarimbo = ajustes.carimbo !== false ? ', sem carimbo' : '';
    return { blob: arquivo, miniatura: null, carimbada: false, aviso: `Não consegui reduzir a foto; guardei a original (ocupa mais espaço${semCarimbo}).` };
  } finally {
    if (img && img.close) img.close();
  }
}

/** Foto tirada de um quadro do vídeo da câmera dentro do app. Mesmo retorno de prepararFoto. */
export async function prepararDeVideo(video, ajustes, quando = Date.now()) {
  return gerar(video, ajustes, quando);
}
