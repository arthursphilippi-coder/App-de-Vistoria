// Grava a data da foto dentro do JPEG (EXIF DateTimeOriginal e o fuso). Sem tela, testável.
// A redução da foto no navegador descarta os dados internos; aqui eles voltam só com a data.
import { partesLocais, offsetTexto } from './datas.js';

const ehExif = (b, i) => b[i] === 0x45 && b[i + 1] === 0x78 && b[i + 2] === 0x69 && b[i + 3] === 0x66;

function jaTemExif(b) {
  let i = 2;
  while (i + 4 <= b.length && b[i] === 0xff && b[i + 1] !== 0xda) {
    if (b[i + 1] === 0xe1 && ehExif(b, i + 4)) return true;
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  return false;
}

function blocoExif(ms, offsetMin) {
  const p = partesLocais(ms, offsetMin);
  const data = `${p.ano}:${p.mes}:${p.dia} ${p.hora}:${p.minuto}:${p.segundo}\0`;  // 20 bytes
  const fuso = `${offsetTexto(offsetMin)}\0`;                                        // 7 bytes
  const TIFF = 10;                              // FF E1 + tamanho (2) + "Exif\0\0" (6)
  const IFD0 = 8, EXIF_IFD = 26, DADOS = 56;    // posições contadas a partir do início do TIFF
  const total = DADOS + data.length + fuso.length;
  const saida = new Uint8Array(TIFF + total);
  const v = new DataView(saida.buffer);
  const escrever = (texto, pos) => { for (let i = 0; i < texto.length; i++) saida[pos + i] = texto.charCodeAt(i); };
  const entrada = (pos, marca, tipo, qtd, valor) => {
    v.setUint16(pos, marca, true); v.setUint16(pos + 2, tipo, true);
    v.setUint32(pos + 4, qtd, true); v.setUint32(pos + 8, valor, true);
  };
  v.setUint16(0, 0xffe1); v.setUint16(2, saida.length - 2); escrever('Exif\0\0', 4);
  escrever('II', TIFF); v.setUint16(TIFF + 2, 42, true); v.setUint32(TIFF + 4, IFD0, true);
  v.setUint16(TIFF + IFD0, 1, true);
  entrada(TIFF + IFD0 + 2, 0x8769, 4, 1, EXIF_IFD);
  v.setUint16(TIFF + EXIF_IFD, 2, true);
  entrada(TIFF + EXIF_IFD + 2, 0x9003, 2, data.length, DADOS);
  entrada(TIFF + EXIF_IFD + 14, 0x9011, 2, fuso.length, DADOS + data.length);
  escrever(data, TIFF + DADOS); escrever(fuso, TIFF + DADOS + data.length);
  return saida;
}

/** Devolve um novo JPEG com a data. Se não for JPEG, ou já tiver Exif, devolve os mesmos bytes. */
export function inserirExif(bytes, ms, offsetMin = new Date(ms).getTimezoneOffset()) {
  if (!bytes || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || jaTemExif(bytes)) return bytes;
  // depois do cabeçalho JFIF, quando ele existe
  const corte = bytes[2] === 0xff && bytes[3] === 0xe0 ? 4 + ((bytes[4] << 8) | bytes[5]) : 2;
  const bloco = blocoExif(ms, offsetMin);
  const saida = new Uint8Array(bytes.length + bloco.length);
  saida.set(bytes.subarray(0, corte), 0);
  saida.set(bloco, corte);
  saida.set(bytes.subarray(corte), corte + bloco.length);
  return saida;
}
