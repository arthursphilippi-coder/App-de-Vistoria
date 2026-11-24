import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, criarZip } from '../js/zip.js';
import { montarPlano, numero, slug, csvCampo, formatarDataHora } from '../js/exporter.js';
import { calcularTamanho } from '../js/images.js';
import { PADROES, normalizarAjustes } from '../js/config.js';

const enc = new TextEncoder();

test('CRC32: valores conhecidos (padrão do ZIP/PNG)', () => {
  assert.equal(crc32(enc.encode('123456789')), 0xcbf43926);
  assert.equal(crc32(new Uint8Array(0)), 0);
  assert.equal(crc32(enc.encode('a')), 0xe8b7be43);
});

test('ZIP: unzip oficial aceita, nomes e conteúdo corretos (inclui acento)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zt-'));
  try {
    const zip = criarZip([
      { nome: '001.jpg', dados: Uint8Array.from([0xff, 0xd8, 1, 2, 3]) },
      { nome: 'descrições.txt', dados: enc.encode('Fissura na parede\r\n') },
    ], new Date(2026, 10, 14, 12, 30, 0));
    const f = join(dir, 'a.zip');
    writeFileSync(f, zip);
    const t = execFileSync('python3', ['-I', '-c',
      'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print("|".join(z.namelist()));print(z.read("001.jpg").hex());print(z.read("descrições.txt").decode())', f]).toString();
    assert.match(t, /001\.jpg\|descrições\.txt/);
    assert.match(t, /ffd8010203/);
    assert.match(t, /Fissura na parede/);
    execFileSync('unzip', ['-tq', f]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('ZIP: lista vazia gera erro claro', () => {
  assert.throws(() => criarZip([]), /Nada para colocar/);
});

const vist = { nome: 'Edifício Aurora – Bloco A', endereco: 'Rua X, 10' };
const t0 = new Date(2026, 10, 14, 9, 5).getTime();

test('Plano: ordena pela ordem de captura (não pela ordem do array)', () => {
  const fotos = [
    { ordem: 3, criadaEm: t0 + 3, descricao: 'terceira' },
    { ordem: 1, criadaEm: t0 + 1, descricao: 'primeira' },
    { ordem: 2, criadaEm: t0 + 2, descricao: 'segunda' },
  ];
  const p = montarPlano(vist, fotos, PADROES, t0);
  assert.deepEqual(p.itens.map((i) => i.descricao), ['primeira', 'segunda', 'terceira']);
  assert.deepEqual(p.itens.map((i) => i.arquivo), ['001.jpg', '002.jpg', '003.jpg']);
  assert.deepEqual(p.itens.map((i) => i.indiceOriginal), [1, 2, 0]);
});

test('Plano: depois de apagar fotos a numeração continua 001,002 (sem buracos)', () => {
  const fotos = [{ ordem: 1, criadaEm: t0, descricao: 'a' }, { ordem: 7, criadaEm: t0, descricao: 'b' }];
  const p = montarPlano(vist, fotos, PADROES, t0);
  assert.deepEqual(p.itens.map((i) => i.arquivo), ['001.jpg', '002.jpg']);
});

test('Plano: foto sem descrição vira aviso e "(sem descrição)"', () => {
  const p = montarPlano(vist, [{ ordem: 1, criadaEm: t0, descricao: '' }, { ordem: 2, criadaEm: t0, descricao: '   ' }, { ordem: 3, criadaEm: t0, descricao: 'ok' }], PADROES, t0);
  assert.equal(p.avisos.length, 1);
  assert.match(p.avisos[0], /2 foto\(s\) sem descrição: 1, 2/);
  assert.match(p.txt, /Descrição: \(sem descrição\)/);
});

test('Plano: sem fotos ou sem vistoria -> erro claro (não trava)', () => {
  assert.throws(() => montarPlano(vist, [], PADROES), /ainda não tem fotos/);
  assert.throws(() => montarPlano(null, [{}], PADROES), /não encontrada/);
});

test('Plano: mais de 999 fotos usa 4 dígitos', () => {
  const fotos = Array.from({ length: 1000 }, (_, i) => ({ ordem: i + 1, criadaEm: t0, descricao: '' }));
  const p = montarPlano(vist, fotos, PADROES, t0);
  assert.equal(p.itens[0].arquivo, '0001.jpg');
  assert.equal(p.itens[999].arquivo, '1000.jpg');
});

test('Plano: CSV com BOM, ponto e vírgula, aspas e quebra de linha tratadas', () => {
  const p = montarPlano(vist, [{ ordem: 1, criadaEm: t0, descricao: 'Trinca; "grave"\noutra linha' }], PADROES, t0);
  assert.ok(p.csv.startsWith('﻿numero;arquivo;data_hora;descricao'));
  assert.match(p.csv, /001;001\.jpg;14\/11\/2026 09:05;"Trinca; ""grave"" outra linha"/);
});

test('Nome do ZIP: sem acento, sem símbolos, com data', () => {
  const p = montarPlano(vist, [{ ordem: 1, criadaEm: t0, descricao: '' }], PADROES, t0);
  assert.equal(p.nomeZip, 'vistoria_edificio-aurora-bloco-a_2026-11-14.zip');
  assert.equal(slug('///'), 'vistoria');
  assert.equal(slug(undefined), 'vistoria');
});

test('Funções simples', () => {
  assert.equal(numero(7, 3), '007');
  assert.equal(csvCampo('a'), 'a');
  assert.equal(csvCampo(null), '');
  assert.equal(formatarDataHora(NaN), '(data desconhecida)');
});

test('Redução de foto: mantém proporção e não aumenta', () => {
  assert.deepEqual(calcularTamanho(4000, 3000, 1920), { largura: 1920, altura: 1440, reduziu: true });
  assert.deepEqual(calcularTamanho(3000, 4000, 1920), { largura: 1440, altura: 1920, reduziu: true });
  assert.deepEqual(calcularTamanho(800, 600, 1920), { largura: 800, altura: 600, reduziu: false });
  assert.throws(() => calcularTamanho(0, 10, 100), /inválido/);
});

test('Ajustes: valores ruins voltam ao sugerido com aviso', () => {
  const r = normalizarAjustes({ ladoMaximoPx: '99999', qualidadeJpeg: 'abc', digitosNumeracao: 4, incluirCsv: false });
  assert.equal(r.ajustes.ladoMaximoPx, PADROES.ladoMaximoPx);
  assert.equal(r.ajustes.qualidadeJpeg, PADROES.qualidadeJpeg);
  assert.equal(r.ajustes.digitosNumeracao, 4);
  assert.equal(r.ajustes.incluirCsv, false);
  assert.equal(r.avisos.length, 2);
  assert.equal(normalizarAjustes({}).avisos.length, 0);
});

// ---------- testes das correções do review ----------
import { extensaoPorTipo, estaExportada } from '../js/exporter.js';
import { mensagemDeErro, classificarEspaco } from '../js/mensagens.js';

test('CSV: texto que começa com = + - @ é neutralizado (não vira fórmula no Excel)', () => {
  for (const ruim of ['=1+1', '+55 11', '-2+3', '@SOMA(A1)']) {
    assert.ok(csvCampo(ruim).startsWith("'"), ruim);
  }
  assert.equal(csvCampo('fissura -2 cm'), 'fissura -2 cm');   // hífen no meio não muda
  const p = montarPlano(vist, [{ ordem: 1, criadaEm: t0, descricao: '=HYPERLINK("http://x")' }], PADROES, t0);
  assert.match(p.csv, /;"'=HYPERLINK\(""http:\/\/x""\)"\r\n$/);
  assert.match(p.txt, /Descrição: =HYPERLINK/);   // o .txt não precisa de proteção
});

test('Arquivo não-JPEG: extensão correta e aviso', () => {
  assert.equal(extensaoPorTipo('image/png'), 'png');
  assert.equal(extensaoPorTipo('image/webp'), 'webp');
  assert.equal(extensaoPorTipo('image/heic'), 'heic');
  assert.equal(extensaoPorTipo(''), 'jpg');
  assert.equal(extensaoPorTipo(undefined), 'jpg');
  const p = montarPlano(vist, [
    { ordem: 1, criadaEm: t0, descricao: 'a', tipo: 'image/jpeg' },
    { ordem: 2, criadaEm: t0, descricao: 'b', tipo: 'image/png' },
  ], PADROES, t0);
  assert.deepEqual(p.itens.map((i) => i.arquivo), ['001.jpg', '002.png']);
  assert.ok(p.avisos.some((a) => /não estão em JPEG.*2/.test(a)));
});

test('Exportada só vale se a exportação veio DEPOIS da última alteração', () => {
  assert.equal(estaExportada(null), false);
  assert.equal(estaExportada({ ultimaExportacao: null, alteradaEm: 5 }), false);
  assert.equal(estaExportada({ ultimaExportacao: 10, alteradaEm: 20 }), false);  // mudou depois de exportar
  assert.equal(estaExportada({ ultimaExportacao: 20, alteradaEm: 20 }), true);
  assert.equal(estaExportada({ ultimaExportacao: 20 }), true);                   // vistoria antiga, sem alteradaEm
});

test('Mensagens de erro: sem espaço, texto comum e erro desconhecido', () => {
  assert.match(mensagemDeErro({ name: 'QuotaExceededError' }), /sem espaço/);
  assert.equal(mensagemDeErro(new Error('falhou X')), 'falhou X');
  assert.match(mensagemDeErro(undefined), /Algo deu errado/);
});

test('Espaço livre: classifica em ok / baixo / crítico / desconhecido', () => {
  const MB = 1024 * 1024;
  assert.equal(classificarEspaco(null), 'desconhecido');
  assert.equal(classificarEspaco(NaN), 'desconhecido');
  assert.equal(classificarEspaco(1 * MB), 'critico');
  assert.equal(classificarEspaco(10 * MB), 'baixo');
  assert.equal(classificarEspaco(500 * MB), 'ok');
});

// ---------- correções do teste em campo (memória e compartilhar) ----------
import { lerCabecalhoJpeg, tamanhoAlvo } from '../js/images.js';
import { formatarMB } from '../js/mensagens.js';

/** monta o começo de um JPEG de mentira: SOI + (EXIF opcional) + SOF0 com o tamanho dado */
function jpegFalso({ largura, altura, orientacao, grande = false, miniaturaEnganosa = false }) {
  const u16 = (n) => (grande ? [n >> 8, n & 255] : [n & 255, n >> 8]);
  const u32 = (n) => (grande ? [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255] : [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24]);
  let exif = [];
  if (orientacao) {
    const tiff = [...(grande ? [0x4d, 0x4d] : [0x49, 0x49]), ...u16(42), ...u32(8), ...u16(1), ...u16(0x0112), ...u16(3), ...u32(1), ...u16(orientacao), 0, 0, ...u32(0)];
    // uma "miniatura" com um SOF falso dentro do EXIF: o leitor NÃO pode se confundir
    const lixo = miniaturaEnganosa ? [0xff, 0xc0, 0, 17, 8, 0, 10, 0, 10, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1] : [];
    const corpo = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff, ...lixo];
    exif = [0xff, 0xe1, (corpo.length + 2) >> 8, (corpo.length + 2) & 255, ...corpo];
  }
  const sof = [0xff, 0xc0, 0, 17, 8, altura >> 8, altura & 255, largura >> 8, largura & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  return Uint8Array.from([0xff, 0xd8, ...exif, ...sof, 0xff, 0xda, 0, 0]);
}

test('Cabeçalho JPEG: lê tamanho e orientação (little e big endian)', () => {
  assert.deepEqual(lerCabecalhoJpeg(jpegFalso({ largura: 4000, altura: 3000 })), { largura: 4000, altura: 3000, orientacao: 1 });
  assert.deepEqual(lerCabecalhoJpeg(jpegFalso({ largura: 4000, altura: 3000, orientacao: 6 })), { largura: 4000, altura: 3000, orientacao: 6 });
  assert.deepEqual(lerCabecalhoJpeg(jpegFalso({ largura: 8000, altura: 6000, orientacao: 8, grande: true })), { largura: 8000, altura: 6000, orientacao: 8 });
});

test('Cabeçalho JPEG: miniatura dentro do EXIF não engana o leitor', () => {
  const r = lerCabecalhoJpeg(jpegFalso({ largura: 4000, altura: 3000, orientacao: 6, miniaturaEnganosa: true }));
  assert.deepEqual(r, { largura: 4000, altura: 3000, orientacao: 6 });   // e não 10x10
});

test('Cabeçalho JPEG: lixo ou arquivo cortado devolve null (sem travar)', () => {
  assert.equal(lerCabecalhoJpeg(null), null);
  assert.equal(lerCabecalhoJpeg(new Uint8Array(0)), null);
  assert.equal(lerCabecalhoJpeg(enc.encode('isto nao e jpeg')), null);
  assert.equal(lerCabecalhoJpeg(Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0, 1])), null);      // tamanho de bloco inválido
  assert.equal(lerCabecalhoJpeg(Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0])), null); // cortado no meio
});

test('Tamanho alvo: foto de lado (EXIF 6/8) sai em pé, e não aumenta foto pequena', () => {
  assert.deepEqual(tamanhoAlvo({ largura: 4000, altura: 3000, orientacao: 1 }, 1920), { largura: 1920, altura: 1440, reduziu: true });
  assert.deepEqual(tamanhoAlvo({ largura: 4000, altura: 3000, orientacao: 6 }, 1920), { largura: 1440, altura: 1920, reduziu: true });
  assert.deepEqual(tamanhoAlvo({ largura: 8000, altura: 6000, orientacao: 8 }, 1920), { largura: 1440, altura: 1920, reduziu: true });
  assert.equal(tamanhoAlvo({ largura: 800, altura: 600, orientacao: 1 }, 1920).reduziu, false);
});

test('Mensagens: erro de compartilhar e tamanho em MB/GB', () => {
  assert.match(mensagemDeErro({ name: 'NotAllowedError' }), /Android não permitiu/);
  assert.equal(formatarMB(null), '?');
  assert.equal(formatarMB(5 * 1024 * 1024), '5 MB');
  assert.equal(formatarMB(3 * 1024 * 1024 * 1024), '3.0 GB');
});
