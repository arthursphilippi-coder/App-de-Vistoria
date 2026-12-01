// Carimbo de data e hora no canto inferior direito da foto. O cálculo é testável sem tela.
import { partesLocais } from './datas.js';

export function textoCarimbo(ms, offsetMin) {
  const p = partesLocais(ms, offsetMin);
  return `${p.dia}/${p.mes}/${p.ano} ${p.hora}:${p.minuto}`;
}

/** Tamanhos em pixels, proporcionais ao menor lado da foto (com um mínimo legível). */
export function geometriaCarimbo(largura, altura) {
  const fonte = Math.max(16, Math.round(Math.min(largura, altura) * 0.035));
  return { fonte, margem: Math.round(fonte * 0.6), folga: Math.round(fonte * 0.35) };
}

export function desenharCarimbo(ctx, largura, altura, texto) {
  const { margem, folga, fonte: inicial } = geometriaCarimbo(largura, altura);
  let fonte = inicial;
  ctx.save();
  const aplicar = () => { ctx.font = `bold ${fonte}px sans-serif`; return ctx.measureText(texto).width; };
  let larguraTexto = aplicar();
  const maximo = largura - 2 * margem - 2 * folga;
  if (larguraTexto > maximo) {                          // foto estreita: encolhe a letra até caber
    fonte = Math.max(1, Math.floor((fonte * maximo) / larguraTexto));
    larguraTexto = aplicar();
  }
  const w = Math.ceil(larguraTexto) + 2 * folga;
  const h = fonte + 2 * folga;
  const x = largura - margem - w;
  const y = altura - margem - h;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(texto, x + folga, y + h / 2);
  ctx.restore();
}
