// Câmera dentro do app: pede SEMPRE a lente traseira (resolve a câmera abrindo na frontal).
// Sem tela: recebe o "mediaDevices" por parâmetro para ser testável.

/** Lado (pixels) que pedimos ao sensor: segue o ajuste da foto, entre 1280 e 3840. */
export function ladoDoVideo(ladoMaximoPx) {
  const n = Number(ladoMaximoPx);
  if (!Number.isFinite(n)) return 1920;
  return Math.min(3840, Math.max(1280, Math.round(n)));
}

export function restricoes(lado, exata) {
  return {
    audio: false,
    video: { facingMode: exata ? { exact: 'environment' } : { ideal: 'environment' }, width: { ideal: lado }, height: { ideal: lado }, resizeMode: 'none' },   // 'none' = sem recorte nem esticamento: só formatos reais do sensor
  };
}

function erro(nome) { const e = new Error(nome); e.name = nome; return e; }
function parar(stream) { stream.getTracks().forEach((t) => t.stop()); }

/** Abre a câmera traseira. Tenta "exata"; se o aparelho recusar, tenta "preferida" e confere a lente. */
export async function abrirTraseira(md, lado) {
  if (!md || typeof md.getUserMedia !== 'function') throw erro('NotSupportedError');
  try {
    return { stream: await md.getUserMedia(restricoes(lado, true)), exata: true };
  } catch (e) {
    if (!['OverconstrainedError', 'ConstraintNotSatisfiedError', 'NotFoundError'].includes(e && e.name)) throw e;
  }
  const stream = await md.getUserMedia(restricoes(lado, false));
  const t = stream.getVideoTracks()[0];
  const lente = t && t.getSettings ? t.getSettings().facingMode : undefined;
  if (lente === 'user') { parar(stream); throw erro('SoFrontal'); }
  return { stream, exata: false };
}

export function pararCamera(stream) { if (stream) parar(stream); }
