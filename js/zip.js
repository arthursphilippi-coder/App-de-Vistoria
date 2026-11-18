// Gerador de ZIP simples (sem compressão — fotos JPEG já são comprimidas).
// Sem dependências. Nomes em UTF-8 (acentos funcionam).

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABELA_CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dataDos(d) {
  const ano = Math.max(d.getFullYear(), 1980);
  const hora = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const data = ((ano - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { hora, data };
}

/** entradas: [{ nome: string, dados: Uint8Array, data?: Date }] -> Uint8Array do .zip */
export function criarZip(entradas, agora = new Date()) {
  if (!Array.isArray(entradas) || entradas.length === 0) throw new Error('Nada para colocar no ZIP.');
  if (entradas.length > 65535) throw new Error('Arquivos demais para um ZIP simples.');
  const enc = new TextEncoder();
  const partes = [];
  const central = [];
  let deslocamento = 0;

  for (const e of entradas) {
    const nome = enc.encode(e.nome);
    const dados = e.dados;
    const { hora, data } = dataDos(e.data || agora);
    const crc = crc32(dados);
    const cab = new DataView(new ArrayBuffer(30));
    cab.setUint32(0, 0x04034b50, true);
    cab.setUint16(4, 20, true);
    cab.setUint16(6, 0x0800, true); // nomes em UTF-8
    cab.setUint16(8, 0, true);      // sem compressão
    cab.setUint16(10, hora, true);
    cab.setUint16(12, data, true);
    cab.setUint32(14, crc, true);
    cab.setUint32(18, dados.length, true);
    cab.setUint32(22, dados.length, true);
    cab.setUint16(26, nome.length, true);
    cab.setUint16(28, 0, true);
    partes.push(new Uint8Array(cab.buffer), nome, dados);

    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true);
    cen.setUint16(12, hora, true);
    cen.setUint16(14, data, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, dados.length, true);
    cen.setUint32(24, dados.length, true);
    cen.setUint16(28, nome.length, true);
    cen.setUint32(42, deslocamento, true);
    central.push(new Uint8Array(cen.buffer), nome);

    deslocamento += 30 + nome.length + dados.length;
  }

  const tamCentral = central.reduce((s, p) => s + p.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, entradas.length, true);
  fim.setUint16(10, entradas.length, true);
  fim.setUint32(12, tamCentral, true);
  fim.setUint32(16, deslocamento, true);

  const todas = [...partes, ...central, new Uint8Array(fim.buffer)];
  const total = todas.reduce((s, p) => s + p.length, 0);
  if (total > 0xffffffff) throw new Error('ZIP maior que 4 GB: exporte em partes.');
  const saida = new Uint8Array(total);
  let pos = 0;
  for (const p of todas) { saida.set(p, pos); pos += p.length; }
  return saida;
}
