// Redução da foto (economiza espaço no celular). Funções de cálculo são puras e testáveis.

export function calcularTamanho(largura, altura, ladoMaximo) {
  if (!(largura > 0) || !(altura > 0)) throw new Error('Tamanho de imagem inválido.');
  const maior = Math.max(largura, altura);
  if (maior <= ladoMaximo) return { largura, altura, reduziu: false };
  const f = ladoMaximo / maior;
  return { largura: Math.round(largura * f), altura: Math.round(altura * f), reduziu: true };
}

async function abrirImagem(arquivo) {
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

function paraBlob(canvas, qualidade) {
  return new Promise((ok, erro) => canvas.toBlob((b) => (b ? ok(b) : erro(new Error('Falha ao gerar JPEG'))), 'image/jpeg', qualidade));
}

async function desenhar(img, lado, qualidade) {
  const w = img.width, h = img.height;
  const t = calcularTamanho(w, h, lado);
  const c = document.createElement('canvas');
  c.width = t.largura; c.height = t.altura;
  c.getContext('2d').drawImage(img, 0, 0, t.largura, t.altura);
  return paraBlob(c, qualidade);
}

/** Retorna { blob, miniatura, aviso? }. Se não conseguir reduzir, guarda a original (uma vez só) e avisa. */
export async function prepararFoto(arquivo, ajustes) {
  let img;
  try {
    img = await abrirImagem(arquivo);
    const blob = await desenhar(img, ajustes.ladoMaximoPx, ajustes.qualidadeJpeg / 100);
    let miniatura = null;
    try { miniatura = await desenhar(img, 240, 0.7); } catch { /* sem prévia, mas a foto está salva */ }
    return { blob, miniatura };
  } catch {
    return { blob: arquivo, miniatura: null, aviso: 'Não consegui reduzir a foto; guardei a original (ocupa mais espaço).' };
  } finally {
    if (img && img.close) img.close();
  }
}
