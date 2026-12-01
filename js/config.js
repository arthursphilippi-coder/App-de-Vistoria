// PREMISSAS EDITÁVEIS (tela "Ajustes" do app).
// Todos os valores abaixo são SUGESTÕES iniciais, não regras de norma.
export const VERSAO_APP = '0.3.0';

export const PADROES = {
  ladoMaximoPx: 1920,      // sugestão: fotos reduzidas para no máx. 1920 px (economiza espaço)
  qualidadeJpeg: 85,       // sugestão: qualidade 85% (boa para laudo, arquivo leve)
  digitosNumeracao: 3,     // sugestão: 001, 002, ... (vira 4 dígitos se passar de 999 fotos)
  incluirTxt: true,        // arquivo descricoes.txt
  incluirCsv: true,        // planilha descricoes.csv (abre no Excel)
  camera: 'app',           // 'app' = câmera dentro do app (sempre traseira); 'android' = câmera do Android
  carimbo: true,           // data e hora no canto inferior direito da foto (permanente)
};

export const OPCOES_CAMERA = ['app', 'android'];

// Mesmos valores do contrato (contratos/vistoria.schema.json).
export const TIPOS_DOCUMENTO = [
  ['vistoria_obra', 'Vistoria de obra'],
  ['vistoria_recebimento', 'Recebimento de imóvel'],
  ['vistoria_avaliacao', 'Vistoria de avaliação'],
  ['vistoria_cautelar_vizinhanca', 'Cautelar de vizinhança'],
  ['vistoria_locacao', 'Vistoria de locação'],
  ['inspecao_predial', 'Inspeção predial'],
  ['laudo_tecnico', 'Laudo técnico'],
  ['outro', 'Outro'],
];

export const LIMITES = {
  ladoMaximoPx: [640, 4000],
  qualidadeJpeg: [50, 100],
  digitosNumeracao: [2, 6],
};

// Garante que ajustes salvos/digitados são válidos; volta ao padrão se não forem.
export function normalizarAjustes(entrada = {}) {
  const saida = { ...PADROES };
  const avisos = [];
  for (const chave of Object.keys(LIMITES)) {
    if (entrada[chave] === undefined || entrada[chave] === '') continue;
    const n = Number(entrada[chave]);
    const [min, max] = LIMITES[chave];
    if (!Number.isFinite(n) || n < min || n > max) {
      avisos.push(`"${chave}" fora do intervalo ${min}–${max}; usei o valor sugerido (${PADROES[chave]}).`);
    } else {
      saida[chave] = Math.round(n);
    }
  }
  for (const chave of ['incluirTxt', 'incluirCsv', 'carimbo']) {
    if (typeof entrada[chave] === 'boolean') saida[chave] = entrada[chave];
  }
  if (entrada.camera !== undefined) {
    if (OPCOES_CAMERA.includes(entrada.camera)) saida.camera = entrada.camera;
    else avisos.push(`"camera" inválida; usei o valor sugerido (${PADROES.camera}).`);
  }
  return { ajustes: saida, avisos };
}
