import * as db from './storage.js';
import { PADROES, LIMITES, TIPOS_DOCUMENTO, VERSAO_APP, normalizarAjustes } from './config.js';
import { dadosDoFormulario } from './cadastro.js';
import { prepararFoto, prepararDeVideo } from './images.js';
import { abrirTraseira, pararCamera, ladoDoVideo } from './camera.js';
import { montarPlano, montarJson, formatarDataHora, estaExportada } from './exporter.js';
import { criarZip } from './zip.js';
import { mensagemDeErro, mensagemCamera, classificarEspaco, formatarMB } from './mensagens.js';

const tela = document.getElementById('tela');
const toastEl = document.getElementById('toast');
const camera = document.getElementById('camera');
let ajustes = { ...PADROES };
let urlsAbertas = [];
let toastTimer;
let rotaAtual = 0;     // sobe a cada troca de tela; evita tela antiga aparecer por cima da nova
let pendente = null;   // descrição ainda não gravada da foto aberta

// ---------- utilidades de tela ----------
function h(tag, attrs = {}, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const f of filhos.flat()) if (f != null && f !== false) el.append(f.nodeType ? f : document.createTextNode(String(f)));
  return el;
}
function avisar(msg, tipo = '', ms = 5000) {
  toastEl.textContent = msg; toastEl.className = tipo; toastEl.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, ms);
}
function urlDoBlob(blob) { const u = URL.createObjectURL(blob); urlsAbertas.push(u); return u; }
function limpar() { urlsAbertas.forEach((u) => URL.revokeObjectURL(u)); urlsAbertas = []; tela.replaceChildren(); window.scrollTo(0, 0); }
function ir(hash) { location.hash = hash; }
async function seguro(fn) {
  try { return await fn(); } catch (e) { console.error(e); avisar(mensagemDeErro(e), 'erro', 8000); }
}

// ---------- descrição: grava sozinha ----------
function salvarPendente(p = pendente) {
  if (!p) return Promise.resolve();
  if (p.sujo) {
    p.sujo = false;
    p.emCurso = db.atualizarDescricao(p.id, p.ler()).catch((e) => { p.sujo = true; throw e; });
  }
  return p.emCurso || Promise.resolve();
}
window.addEventListener('pagehide', () => { salvarPendente().catch(() => {}); });
document.addEventListener('visibilitychange', () => { if (document.hidden) salvarPendente().catch(() => {}); });

// ---------- telas ----------
async function telaLista() {
  const vez = rotaAtual;
  const vistorias = await db.listarVistorias();
  if (vez !== rotaAtual) return;
  limpar();
  tela.append(
    h('div', { class: 'topo' }, h('h1', {}, 'Minhas vistorias'), h('button', { class: 'sec mini', onclick: () => ir('#/ajustes') }, '⚙ Ajustes')),
    h('button', { onclick: () => ir('#/nova') }, '+ Nova vistoria'),
  );
  if (!vistorias.length) tela.append(h('p', { class: 'vazio' }, 'Nenhuma vistoria ainda. Toque em "Nova vistoria" para começar.'));
  for (const v of vistorias) {
    tela.append(h('div', { class: 'cartao clic', onclick: () => ir(`#/v/${v.id}`) },
      h('strong', {}, v.nome || '(sem nome)'),
      h('div', { class: 'dica' }, v.endereco || 'sem endereço'),
      h('div', { class: 'dica' }, `${v.totalFotos} foto(s) · criada em ${formatarDataHora(v.criadaEm)} `,
        v.totalFotos ? (estaExportada(v) ? h('span', { class: 'selo ok' }, 'exportada') : h('span', { class: 'selo' }, 'não exportada')) : null),
    ));
  }
}

// Campos do cadastro, todos opcionais. "v" preenche os valores quando é edição.
function formularioCadastro(v = {}) {
  const texto = (valor, dica) => h('input', { type: 'text', value: valor || '', placeholder: dica, autocomplete: 'off' });
  const campos = {
    nome: texto(v.nome, 'Ex.: Edifício Aurora – Bloco A'),
    endereco: texto(v.endereco, 'Rua, número, cidade'),
    cliente: texto(v.cliente, ''),
    area: texto(v.areaM2 ? String(v.areaM2).replace('.', ',') : '', 'Ex.: 85,5'),
    tipoDocumento: h('select', {}, h('option', { value: '' }, '(não informado)'),
      TIPOS_DOCUMENTO.map(([valor, rotulo]) => h('option', { value: valor }, rotulo))),
    responsavel: texto(v.responsavel, ''),
  };
  campos.area.setAttribute('inputmode', 'decimal');
  campos.tipoDocumento.value = v.tipoDocumento || '';
  const rotulos = { nome: 'Nome da vistoria', endereco: 'Endereço / local', cliente: 'Cliente', area: 'Área (m²)', tipoDocumento: 'Tipo de documento', responsavel: 'Responsável' };
  return {
    elementos: Object.entries(campos).flatMap(([chave, el]) => [h('label', {}, rotulos[chave]), el]),
    campos,
    ler: () => Object.fromEntries(Object.entries(campos).map(([chave, el]) => [chave, el.value])),
  };
}

/** Lê o formulário; se algo estiver errado, avisa, leva ao campo e devolve null. */
function dadosValidos(form, ms) {
  const r = dadosDoFormulario(form.ler(), ms);
  if (r.avisos.length) { avisar(r.avisos.join(' '), 'aviso'); form.campos.area.focus(); return null; }
  return r.dados;
}

function telaNova() {
  limpar();
  const form = formularioCadastro();
  let criando = false;
  const criar = (dados) => seguro(async () => {
    if (criando) return;
    criando = true;
    try {
      const v = await db.criarVistoria(dados);
      location.replace(`#/v/${v.id}`);
    } finally { criando = false; }
  });
  tela.append(
    h('div', { class: 'topo' }, h('button', { class: 'sec mini', onclick: () => history.back() }, '←'), h('h1', {}, 'Nova vistoria')),
    h('p', { class: 'dica' }, 'Tudo é opcional. Sem nome, o app usa a data e a hora.'),
    ...form.elementos,
    h('div', { class: 'linha' },
      h('button', { class: 'sec', onclick: () => {
        if (Object.values(form.ler()).some((x) => x.trim()) && !confirm('Pular o cadastro e descartar o que foi digitado?')) return;
        criar(dadosDoFormulario({}, Date.now()).dados);
      } }, 'Pular'),
      h('button', { onclick: () => { const dados = dadosValidos(form, Date.now()); if (dados) criar(dados); } }, 'Criar')),
  );
}

async function telaDados(id) {
  const vez = rotaAtual;
  const v = await db.obterVistoria(id);
  if (vez !== rotaAtual) return;
  if (!v) { avisar('Vistoria não encontrada.', 'erro'); return ir('#/'); }
  limpar();
  const form = formularioCadastro(v);
  tela.append(
    h('div', { class: 'topo' }, h('button', { class: 'sec mini', onclick: () => history.back() }, '←'), h('h1', {}, 'Dados da vistoria')),
    ...form.elementos,
    h('div', { class: 'linha' },
      h('button', { class: 'sec', onclick: () => history.back() }, 'Cancelar'),
      h('button', { onclick: () => seguro(async () => {
        const dados = dadosValidos(form, v.criadaEm);
        if (!dados) return;
        await db.atualizarVistoria(id, { ...dados, endereco: dados.endereco || '', alteradaEm: Date.now() });
        history.back();   // volta para a vistoria sem repetir a tela no histórico
      }) }, 'Salvar dados')),
  );
}

async function telaVistoria(id) {
  const vez = rotaAtual;
  const v = await db.obterVistoria(id);
  if (vez !== rotaAtual) return;
  if (!v) { avisar('Vistoria não encontrada.', 'erro'); return ir('#/'); }
  const fotos = await db.listarFotos(id);
  if (vez !== rotaAtual) return;
  limpar();
  tela.append(
    h('div', { class: 'topo' }, h('button', { class: 'sec mini', onclick: () => ir('#/') }, '←'), h('h1', {}, v.nome || '(sem nome)')),
    h('div', { class: 'dica' }, [v.cliente, v.endereco].filter(Boolean).join(' · ')),
    h('button', { class: 'sec mini', onclick: () => ir(`#/dados/${id}`) }, '✎ Dados'),
    h('div', { class: 'linha' },
      h('button', { onclick: () => tirarFoto(id) }, '📷 Tirar foto'),
    ),
    h('div', { class: 'linha' },
      h('button', { class: 'sec', disabled: !fotos.length, onclick: () => ir(`#/exportar/${id}`) }, '📦 Exportar'),
      h('button', { class: 'perigo', onclick: () => seguro(async () => {
        if (!confirm(`Apagar a vistoria "${v.nome}" e TODAS as ${fotos.length} foto(s)? Não dá para desfazer.`)) return;
        await db.apagarVistoria(id); ir('#/');
      }) }, 'Apagar vistoria')),
  );
  if (fotos.length && !estaExportada(v)) tela.append(h('p', { class: 'dica' }, '⚠ Há alterações ainda não exportadas. Exporte para guardar uma cópia fora do app.'));
  if (!fotos.length) tela.append(h('p', { class: 'vazio' }, 'Nenhuma foto ainda. Toque em "Tirar foto".'));
  tela.append(h('h2', {}, `Fotos (${fotos.length}) — na ordem em que foram tiradas`));
  fotos.forEach((f, i) => {
    tela.append(h('div', { class: 'cartao' },
      h('div', { class: 'item clic', onclick: () => ir(`#/f/${f.id}`) },
        f.miniatura ? h('img', { src: urlDoBlob(f.miniatura), alt: `Foto ${i + 1}` }) : h('div', { class: 'sem-previa' }, 'sem prévia'),
        h('div', { class: 'txt' },
          h('div', { class: 'num' }, `Foto ${i + 1}`, ' ', h('span', { class: 'dica' }, formatarDataHora(f.criadaEm))),
          f.descricao ? h('div', {}, f.descricao) : h('div', { class: 'vazio' }, 'sem descrição'))),
      h('div', { class: 'linha' },
        h('button', { class: 'sec mini', disabled: i === 0, onclick: () => seguro(async () => { await db.trocarOrdem(f.id, fotos[i - 1].id); await telaVistoria(id); }) }, '▲ Subir'),
        h('button', { class: 'sec mini', disabled: i === fotos.length - 1, onclick: () => seguro(async () => { await db.trocarOrdem(f.id, fotos[i + 1].id); await telaVistoria(id); }) }, '▼ Descer')),
    ));
  });
}

async function telaFoto(fotoId) {
  const vez = rotaAtual;
  const f = await db.obterFoto(fotoId);
  if (vez !== rotaAtual) return;
  if (!f) { avisar('Foto não encontrada.', 'erro'); return ir('#/'); }
  const [fotos, blob] = await Promise.all([db.listarFotos(f.vistoriaId), db.lerBlob(fotoId)]);
  if (vez !== rotaAtual) return;
  const posicao = fotos.findIndex((x) => x.id === fotoId) + 1;
  limpar();
  const area = h('textarea', { placeholder: 'Descreva o que constatou (pode deixar em branco)', maxlength: '2000' });
  area.value = f.descricao || '';
  const p = { id: fotoId, ler: () => area.value.trim(), sujo: false, emCurso: null };
  pendente = p;
  let timer;
  area.addEventListener('input', () => {
    p.sujo = true; clearTimeout(timer);
    timer = setTimeout(() => salvarPendente(p).catch(() => {}), 500);   // grava sozinho
  });
  area.addEventListener('blur', () => salvarPendente(p).catch(() => {}));
  const salvar = () => salvarPendente(p);
  tela.append(
    h('div', { class: 'topo' }, h('button', { class: 'sec mini', onclick: () => seguro(async () => { await salvar(); ir(`#/v/${f.vistoriaId}`); }) }, '← Voltar'), h('h1', {}, `Foto ${posicao}`)),
    blob ? h('img', { class: 'foto-grande', src: urlDoBlob(blob), alt: `Foto ${posicao}` }) : h('p', { class: 'selo' }, '⚠ Não encontrei a imagem desta foto.'),
    h('label', {}, 'Descrição'), area,
    h('div', { class: 'dica' }, 'Grava sozinho enquanto você digita. Pode deixar em branco: a foto já está salva.'),
    h('div', { class: 'barra-fixa' },
      h('button', { onclick: () => {
        if (usaCameraDoApp()) { seguro(async () => { await salvar(); location.replace(`#/camera/${f.vistoriaId}`); }); return; }
        abrirCamera(f.vistoriaId); /* abre já, no toque */
        seguro(async () => { await salvar(); location.replace(`#/v/${f.vistoriaId}`); });
      } }, '✔ Salvar e tirar próxima foto'),
      h('div', { class: 'linha' },
        h('button', { class: 'sec', onclick: () => seguro(async () => { await salvar(); ir(`#/v/${f.vistoriaId}`); }) }, 'Salvar e terminar'),
        h('button', { class: 'perigo', onclick: () => seguro(async () => {
          if (!confirm('Apagar esta foto?')) return;
          clearTimeout(timer); pendente = null;
          await db.apagarFoto(fotoId); ir(`#/v/${f.vistoriaId}`);
        }) }, 'Apagar foto'))),
  );
}

async function telaExportar(id) {
  const vez = rotaAtual;
  const v = await db.obterVistoria(id);
  if (vez !== rotaAtual) return;
  if (!v) return ir('#/');
  const fotos = await db.listarFotos(id);
  if (vez !== rotaAtual) return;
  let plano;
  try { plano = montarPlano(v, fotos, ajustes); } catch (e) { avisar(e.message, 'erro'); return ir(`#/v/${id}`); }

  // Arquivos soltos, já prontos ANTES do toque: o Android só deixa compartilhar logo após o toque
  // (cerca de 5 s). Montar tudo depois do toque faz o "Compartilhar" falhar.
  const soltos = [];
  for (const it of plano.itens) {
    const foto = fotos[it.indiceOriginal];
    const blob = await db.lerBlob(foto.id);
    if (!blob) { avisar(`A imagem da foto ${it.numero} não foi encontrada no celular.`, 'erro', 8000); return ir(`#/v/${id}`); }
    soltos.push(new File([blob], it.arquivo, { type: blob.type || 'image/jpeg', lastModified: foto.criadaEm }));
  }
  if (vez !== rotaAtual) return;
  const textos = [];
  if (ajustes.incluirTxt) textos.push(new File([plano.txt], 'descricoes.txt', { type: 'text/plain' }));
  if (ajustes.incluirCsv) textos.push(new File([plano.csv], 'descricoes.csv', { type: 'text/csv' }));

  // Dados da vistoria para o programa de laudos: sempre vai no ZIP.
  const dados = new File([montarJson(v, fotos, plano, Date.now(), VERSAO_APP)], 'vistoria.json', { type: 'application/json' });

  // O Chrome só compartilha alguns tipos (imagem, texto, PDF…). ZIP NÃO está na lista.
  // Testamos do mais completo para o mais simples e usamos o primeiro que o Android aceitar.
  const podeCompartilhar = (arqs) => { try { return !!(navigator.canShare && arqs.length && navigator.canShare({ files: arqs })); } catch { return false; } };
  const candidatos = [[...soltos, ...textos], [...soltos, ...textos.slice(0, 1)], soltos];
  const semDados = candidatos.find(podeCompartilhar) || null;
  const comDados = [...soltos, ...textos, dados];
  let conjunto = podeCompartilhar(comDados) ? comDados : semDados;
  const AVISO_SEM_DADOS = 'O Compartilhar vai sem o vistoria.json (o Android não aceita). O pacote completo é o "Baixar ZIP".';

  limpar();
  const status = h('p', { class: 'dica' }, '');
  tela.append(
    h('div', { class: 'topo' }, h('button', { class: 'sec mini', onclick: () => history.back() }, '←'), h('h1', {}, 'Exportar')),
    h('div', { class: 'cartao' },
      h('strong', {}, v.nome), h('div', {}, `${fotos.length} foto(s): ${plano.itens[0].arquivo} até ${plano.itens.at(-1).arquivo}`),
      h('div', { class: 'dica' }, `ZIP: ${plano.nomeZip}`),
      h('div', { class: 'dica' }, 'Conteúdo do ZIP: fotos numeradas' + (ajustes.incluirTxt ? ' + descricoes.txt' : '') + (ajustes.incluirCsv ? ' + descricoes.csv' : '') + ' + vistoria.json.')),
  );
  for (const a of plano.avisos) tela.append(h('p', { class: 'selo' }, '⚠ ' + a));

  const marcarExportada = async (msg) => {
    await db.atualizarVistoria(id, { ultimaExportacao: Date.now() });
    avisar(msg + ' Depois de conferir, apague esta vistoria para liberar espaço no celular.', '', 9000);
  };
  const montarZip = async () => {
    status.textContent = 'Montando o ZIP… aguarde.';
    try {
      const enc = new TextEncoder();
      const entradas = [];
      for (const f of soltos) entradas.push({ nome: f.name, dados: new Uint8Array(await f.arrayBuffer()), data: new Date(f.lastModified) });
      for (const t of [...textos, dados]) entradas.push({ nome: t.name, dados: enc.encode(await t.text()) });
      return new File([criarZip(entradas)], plano.nomeZip, { type: 'application/zip' });
    } finally { status.textContent = ''; }
  };

  tela.append(
    h('div', { class: 'linha' }, h('button', { onclick: () => seguro(async () => {
      const arq = await montarZip();
      const a = h('a', { href: urlDoBlob(arq), download: arq.name }); document.body.append(a); a.click(); a.remove();
      await marcarExportada('Salvo na pasta Downloads.');   // só marca depois de entregar o download ao Android
    }) }, '⬇ Baixar ZIP')),
  );
  if (conjunto) {
    const aviso = h('p', { class: 'selo', hidden: conjunto === comDados }, AVISO_SEM_DADOS);
    const botao = h('button', { class: 'sec', onclick: () => seguro(async () => {
      // share é a PRIMEIRA coisa feita no toque (tudo já está pronto)
      const enviado = conjunto;
      try { await navigator.share({ files: enviado, title: v.nome }); }
      catch (e) {
        if (e.name === 'AbortError') { avisar('Compartilhamento cancelado. A vistoria continua como NÃO exportada.', 'aviso', 7000); return; }
        if (enviado === comDados && semDados) {   // alguns Android só recusam o JSON na hora do envio
          conjunto = semDados; aviso.hidden = false; botao.textContent = `↗ Compartilhar ${conjunto.length} arquivos`;
          avisar('O Android recusou o envio com o vistoria.json. Toque de novo para enviar sem ele.', 'aviso', 9000); return;
        }
        throw e;   // a mensagem amigável sai em seguro()
      }
      await marcarExportada(enviado === comDados ? 'Compartilhado.' : 'Compartilhado sem o vistoria.json: baixe também o ZIP antes de apagar a vistoria.');   // só marca se o compartilhamento foi concluído
    }) }, `↗ Compartilhar ${conjunto.length} arquivos`);
    tela.append(
      h('div', { class: 'linha' }, botao),
      aviso,
      h('p', { class: 'dica' }, 'Envia os arquivos soltos (sem ZIP). Prefira Drive ou e-mail: o WhatsApp comprime as fotos e pode trocar a ordem.'),
    );
  } else {
    tela.append(h('p', { class: 'dica' }, 'Este celular não oferece "Compartilhar" para estes arquivos. Use "Baixar ZIP" e depois abra o app Arquivos → Downloads → toque no ZIP → Compartilhar.'));
  }
  tela.append(status);
}

function telaAjustes() {
  limpar();
  const campos = {};
  const mk = (chave, rotulo, dica) => {
    campos[chave] = h('input', { type: 'number', inputmode: 'numeric', value: ajustes[chave], min: LIMITES[chave][0], max: LIMITES[chave][1] });
    return h('div', { class: 'premissa' }, h('label', {}, rotulo), campos[chave],
      h('div', { class: 'dica' }, `Valor sugerido: ${PADROES[chave]} (aceita ${LIMITES[chave][0]}–${LIMITES[chave][1]}). ${dica}`));
  };
  const armazenamento = h('p', { class: 'dica' }, 'Calculando…');
  db.infoArmazenamento().then((i) => {
    armazenamento.textContent = `Usado pelo app: ${formatarMB(i.usado)} de ${formatarMB(i.cota)} (estimativa do Chrome). Guarda após fechar o Chrome: ${i.persistente === null ? 'não informado' : (i.persistente ? 'sim' : 'não garantido')}. Exportar NÃO apaga: depois de conferir o ZIP, apague a vistoria para liberar espaço.`;
  });
  const selCamera = h('select', {},
    h('option', { value: 'app' }, 'Câmera dentro do app (sempre a traseira)'),
    h('option', { value: 'android' }, 'Câmera do Android (aplicativo de câmera do celular)'));
  selCamera.value = ajustes.camera;
  const txt = h('input', { type: 'checkbox' }); txt.checked = ajustes.incluirTxt;
  const csv = h('input', { type: 'checkbox' }); csv.checked = ajustes.incluirCsv;
  const carimbo = h('input', { type: 'checkbox' }); carimbo.checked = ajustes.carimbo;
  tela.append(
    h('div', { class: 'topo' }, h('button', { class: 'sec mini', onclick: () => history.back() }, '←'), h('h1', {}, 'Ajustes')),
    h('p', { class: 'dica' }, 'Estes valores são sugestões iniciais (marcados em amarelo). Mude se quiser.'),
    mk('ladoMaximoPx', 'Tamanho máximo da foto (pixels)', 'Maior = mais detalhe, mas ocupa mais espaço.'),
    mk('qualidadeJpeg', 'Qualidade da foto (%)', 'Mais alta = mais nítida e mais pesada.'),
    mk('digitosNumeracao', 'Dígitos na numeração', '3 gera 001, 002, 003…'),
    h('div', { class: 'premissa' }, h('label', {}, 'Câmera'), selCamera,
      h('div', { class: 'dica' }, 'Valor sugerido: câmera dentro do app. Ela abre sempre a lente traseira e fica aberta entre as fotos. A câmera do Android tem mais qualidade, mas pode abrir na frontal.')),
    h('label', {}, carimbo, ' Carimbar data e hora na foto'),
    h('div', { class: 'dica' }, 'Fica gravado na foto, no canto inferior direito. Usa o relógio do celular.'),
    h('label', {}, txt, ' Incluir arquivo de texto (descricoes.txt)'),
    h('label', {}, csv, ' Incluir planilha (descricoes.csv)'),
    h('div', { class: 'linha' },
      h('button', { class: 'sec', onclick: () => seguro(async () => { await db.salvarAjustes({}); ajustes = { ...PADROES }; avisar('Valores sugeridos restaurados.'); telaAjustes(); }) }, 'Restaurar sugeridos'),
      h('button', { onclick: () => seguro(async () => {
        const entrada = { incluirTxt: txt.checked, incluirCsv: csv.checked, carimbo: carimbo.checked, camera: selCamera.value };
        for (const k of Object.keys(campos)) entrada[k] = campos[k].value;
        const r = normalizarAjustes(entrada);
        await db.salvarAjustes(r.ajustes); ajustes = r.ajustes;
        if (r.avisos.length) { avisar(r.avisos.join(' '), 'aviso', 9000); telaAjustes(); } else { avisar('Ajustes salvos.'); ir('#/'); }
      }) }, 'Salvar')),
    h('h2', {}, 'Armazenamento'),
    armazenamento,
    h('h2', {}, 'Sobre'),
    h('p', { class: 'dica' }, `Versão ${VERSAO_APP}. Os dados ficam só neste celular. Exporte sempre ao terminar cada vistoria: limpar os dados do Chrome apaga tudo.`),
  );
}

// ---------- câmera dentro do app ----------
let cam = null;            // { stream, video } enquanto a câmera está ligada
let reabrirCam = null;     // função para religar a câmera ao voltar para o app
function desligarCamera() { if (cam) { pararCamera(cam.stream); cam.video.srcObject = null; cam = null; } }
document.addEventListener('visibilitychange', () => {
  if (document.hidden) desligarCamera();
  else if (reabrirCam) reabrirCam();
});

function usaCameraDoApp() {
  return ajustes.camera === 'app' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}
function tirarFoto(vistoriaId) {
  if (usaCameraDoApp()) ir(`#/camera/${vistoriaId}`); else abrirCamera(vistoriaId);
}

async function telaCamera(id) {
  const vez = rotaAtual;
  const v = await db.obterVistoria(id);
  if (vez !== rotaAtual) return;
  if (!v) { avisar('Vistoria não encontrada.', 'erro'); return ir('#/'); }
  let total = (await db.listarFotos(id)).length;
  if (vez !== rotaAtual) return;
  limpar();

  const video = h('video', { class: 'cam-video', autoplay: true, playsinline: true });
  video.muted = true;
  const contador = h('span', { class: 'cam-contador' }, `${total} foto(s)`);
  const status = h('p', { class: 'cam-msg' }, 'Abrindo a câmera…');
  const disparo = h('button', { class: 'cam-disparo', disabled: true, 'aria-label': 'Tirar foto' }, '📷');
  const painelErro = h('div', { class: 'cam-erro', hidden: true });
  let ocupado = false;

  // revisão (foto congelada + descrição)
  const img = h('img', { class: 'foto-grande', alt: 'Foto tirada' });
  const area = h('textarea', { placeholder: 'Descreva o que constatou (pode deixar em branco)', maxlength: '2000' });
  const titulo = h('h1', {}, '');
  const revisao = h('div', { class: 'cam-revisao', hidden: true });
  let urlRev = null, p = null, timer;
  const fecharRevisao = () => {
    revisao.hidden = true; if (urlRev) { URL.revokeObjectURL(urlRev); urlRev = null; }
    img.removeAttribute('src'); area.value = ''; p = null; pendente = null;
  };
  const gravar = async () => { clearTimeout(timer); if (p) await salvarPendente(p); };
  area.addEventListener('input', () => { if (!p) return; p.sujo = true; clearTimeout(timer); const q = p; timer = setTimeout(() => salvarPendente(q).catch(() => {}), 500); });
  area.addEventListener('blur', () => { if (p) salvarPendente(p).catch(() => {}); });
  revisao.append(
    h('div', { class: 'cam-revisao-corpo' }, titulo, img, h('label', {}, 'Descrição'), area,
      h('div', { class: 'dica' }, 'Grava sozinho. Pode deixar em branco: a foto já está salva.')),
    h('div', { class: 'cam-revisao-barra' },
      h('button', { onclick: () => seguro(async () => { await gravar(); fecharRevisao(); }) }, '✔ Salvar e tirar próxima foto'),
      h('div', { class: 'linha' },
        h('button', { class: 'sec', onclick: () => seguro(async () => { await gravar(); ir(`#/v/${id}`); }) }, 'Salvar e terminar'),
        h('button', { class: 'perigo', onclick: () => seguro(async () => {
          if (!confirm('Apagar esta foto?')) return;
          clearTimeout(timer); const apagar = p && p.id; p = null; pendente = null;
          if (apagar) { await db.apagarFoto(apagar); total--; contador.textContent = `${total} foto(s)`; }
          fecharRevisao();
        }) }, 'Apagar foto'))));

  const ligar = async () => {
    if (cam || vez !== rotaAtual) return;
    painelErro.hidden = true; status.hidden = false; status.textContent = 'Abrindo a câmera…'; disparo.disabled = true;
    try {
      const r = await abrirTraseira(navigator.mediaDevices, ladoDoVideo(ajustes.ladoMaximoPx));
      if (vez !== rotaAtual || cam) { pararCamera(r.stream); return; }   // saiu da tela enquanto abria
      cam = { stream: r.stream, video };
      video.srcObject = r.stream;
      await video.play().catch(() => {});
      status.hidden = true; disparo.disabled = false;
    } catch (e) {
      if (vez !== rotaAtual) return;
      console.error(e);
      status.hidden = true;
      painelErro.hidden = false;
      painelErro.replaceChildren(
        h('p', {}, mensagemCamera(e)),
        h('button', { onclick: ligar }, 'Tentar de novo'),
        h('button', { class: 'sec', onclick: () => { abrirCamera(id); } }, 'Usar a câmera do Android'));
    }
  };
  reabrirCam = ligar;

  disparo.addEventListener('click', () => seguro(async () => {
    if (ocupado || !cam || !video.videoWidth) return;
    ocupado = true; disparo.disabled = true;
    try {
      const agora = Date.now();   // a mesma hora vai para o carimbo, o EXIF e os textos
      const antes = classificarEspaco(await db.espacoLivre());
      const r = await prepararDeVideo(video, ajustes, agora);
      const foto = await db.adicionarFoto(id, { blob: r.blob, miniatura: r.miniatura, criadaEm: agora, carimbada: r.carimbada });
      total++; contador.textContent = `${total} foto(s)`;
      if (navigator.vibrate) navigator.vibrate(30);
      urlRev = URL.createObjectURL(r.blob); img.src = urlRev; titulo.textContent = `Foto ${total}`;
      p = { id: foto.id, ler: () => area.value.trim(), sujo: false, emCurso: null }; pendente = p;
      revisao.hidden = false;
      if (antes === 'baixo' || antes === 'critico') avisar('Pouco espaço guardado para o app. Exporte e apague vistorias já exportadas.', 'aviso', 9000);
    } finally { ocupado = false; disparo.disabled = !cam; }
  }));

  tela.append(h('div', { class: 'cam' },
    video, status, painelErro,
    h('div', { class: 'cam-topo' },
      h('button', { class: 'sec mini', onclick: () => seguro(async () => { await gravar(); ir(`#/v/${id}`); }) }, '← Terminar'),
      contador),
    h('div', { class: 'cam-base' }, disparo),
    revisao));
  ligar();
}

// ---------- câmera do Android (reserva) ----------
let vistoriaDaCamera = null;
function abrirCamera(vistoriaId) {
  vistoriaDaCamera = vistoriaId;
  camera.value = '';
  camera.click();
}
camera.addEventListener('change', () => seguro(async () => {
  const arq = camera.files && camera.files[0];
  if (!arq || !vistoriaDaCamera) return;
  const idVistoria = vistoriaDaCamera;
  const agora = Date.now();   // hora em que a foto entrou no app
  const antes = classificarEspaco(await db.espacoLivre());   // só para AVISAR; nunca impede de tirar foto
  avisar('Salvando foto…', '', 15000);
  const p = await prepararFoto(arq, ajustes, agora);
  const foto = await db.adicionarFoto(idVistoria, { blob: p.blob, miniatura: p.miniatura, criadaEm: agora, carimbada: p.carimbada });
  camera.value = '';
  if (p.aviso) avisar(p.aviso, 'aviso', 8000);
  else if (antes === 'baixo' || antes === 'critico') avisar('Pouco espaço guardado para o app. Exporte e apague vistorias já exportadas.', 'aviso', 9000);
  else toastEl.hidden = true;
  ir(`#/f/${foto.id}`);
}));

// ---------- rotas ----------
async function rotear() {
  const vez = ++rotaAtual;
  desligarCamera(); reabrirCam = null;            // câmera só fica ligada na tela da câmera
  const [, rota, id] = location.hash.split('/');
  await seguro(async () => {
    // grava a descrição antes de sair da foto; se falhar, avisa mas NÃO impede a navegação
    try { await salvarPendente(); } catch (e) { avisar(mensagemDeErro(e), 'erro', 8000); } finally { if (vez === rotaAtual) pendente = null; }
    if (vez !== rotaAtual) return;
    if (!rota) return telaLista();
    if (rota === 'nova') return telaNova();
    if (rota === 'v') return telaVistoria(id);
    if (rota === 'dados') return telaDados(id);
    if (rota === 'f') return telaFoto(id);
    if (rota === 'camera') return telaCamera(id);
    if (rota === 'exportar') return telaExportar(id);
    if (rota === 'ajustes') return telaAjustes();
    return telaLista();
  });
}
window.addEventListener('hashchange', rotear);

async function iniciar() {
  try {
    const r = normalizarAjustes(await db.lerAjustes());
    ajustes = r.ajustes;
    if (r.avisos.length) avisar(r.avisos.join(' '), 'aviso', 8000);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch (e) {
    const topo = document.getElementById('aviso-topo');
    topo.hidden = false; topo.textContent = '⚠ ' + mensagemDeErro(e) + ' As fotos NÃO serão guardadas.';
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  rotear();
}
iniciar();
