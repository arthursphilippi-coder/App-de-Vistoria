// Mensagens de erro em português e classificação de espaço livre (sem tela, testável).

const MB = 1024 * 1024;

export function mensagemDeErro(e) {
  const nome = e && e.name;
  if (nome === 'QuotaExceededError') {
    return 'O celular está sem espaço para guardar. Exporte esta vistoria e apague as antigas.';
  }
  if (nome === 'NotAllowedError') {
    return 'O Android não permitiu isso agora. Tente de novo ou use "Baixar ZIP".';
  }
  if (nome === 'AbortError') return 'Cancelado.';
  if (e && e.message) return e.message;
  return 'Algo deu errado. Tente de novo.';
}

/** livreBytes = cota - uso (ou null se o navegador não informa). */
export function classificarEspaco(livreBytes) {
  if (livreBytes == null || !Number.isFinite(livreBytes)) return 'desconhecido';
  if (livreBytes < 2 * MB) return 'critico';
  if (livreBytes < 50 * MB) return 'baixo';
  return 'ok';
}

export function formatarMB(bytes) {
  if (bytes == null || !Number.isFinite(bytes)) return '?';
  const mb = bytes / MB;
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
}

/** Erros ao abrir a câmera dentro do app. */
export function mensagemCamera(e) {
  const nome = e && e.name;
  if (nome === 'NotAllowedError' || nome === 'SecurityError' || nome === 'PermissionDeniedError') {
    return 'A câmera está bloqueada para este app. No Chrome: toque no cadeado ao lado do endereço > Permissões > Câmera > Permitir. Ou use a câmera do Android.';
  }
  if (nome === 'NotFoundError' || nome === 'DevicesNotFoundError') return 'Não encontrei câmera neste celular. Use a câmera do Android.';
  if (nome === 'NotReadableError' || nome === 'TrackStartError') return 'A câmera está em uso por outro aplicativo. Feche-o e tente de novo.';
  if (nome === 'SoFrontal') return 'Só consegui abrir a câmera da frente. Use a câmera do Android.';
  if (nome === 'NotSupportedError') return 'Este navegador não abre a câmera dentro do app. Use a câmera do Android.';
  return 'Não consegui abrir a câmera dentro do app. Use a câmera do Android.';
}
