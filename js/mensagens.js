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
