import * as db from './storage.js';
import { PADROES, LIMITES, normalizarAjustes } from './config.js';
import { prepararFoto } from './images.js';
import { montarPlano, formatarDataHora, estaExportada } from './exporter.js';
import { criarZip } from './zip.js';
import { mensagemDeErro, classificarEspaco } from './mensagens.js';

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

function telaNova() {
  limpar();
  const nome = h('input', { type: 'text', placeholder: 'Ex.: Edifício Aurora – Bloco A', autocomplete: 'off' });
  const end = h('input', { type: 'text', placeholder: 'Rua, número, cidade', autocomplete: 'off' });
  tela.append(
    h('h1', {}, 'Nova vistoria'),
    h('label', {}, 'Nome da vistoria'), nome,
    h('label', {}, 'Endereço / local (opcional)'), end,
    h('div', { class: 'linha' },
      h('button', { class: 'sec', onclick: () => history.back() }, 'Cancelar'),
      h('button', { onclick: () => seguro(async () => {
        if (!nome.value.trim()) { avisar('Digite um nome para a vistoria.', 'aviso'); nome.focus(); return; }
        const v = await db.criarVistoria({ nome: nome.value, endereco: end.value });
        location.replace(`#/v/${v.id}`);
      }) }, 'Criar')),
  );
  nome.focus();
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
    h('div', { class: 'dica' }, v.endereco || ''),
    h('div', { class: 'linha' },
      h('button', { onclick: () => abrirCamera(id) }, '📷 Tirar foto'),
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
      h('button', { onclick: () => { abrirCamera(f.vistoriaId); /* abre já, no toque */ seguro(async () => { await salvar(); location.replace(`#/v/${f.vistoriaId}`); }); } }, '✔ Salvar e tirar próxima foto'),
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
  limpar();
  let plano;
  try { plano = montarPlano(v, fotos, ajustes); } catch (e) { avisar(e.message, 'erro'); return ir(`#/v/${id}`); }
  const status = h('p', { class: 'dica' }, '');
  tela.append(
    h('div', { class: 'topo' }, h('button', { class: 'sec mini', onclick: () => history.back() }, '←'), h('h1', {}, 'Exportar')),
    h('div', { class: 'cartao' },
      h('strong', {}, v.nome), h('div', {}, `${fotos.length} foto(s): ${plano.itens[0].arquivo} até ${plano.itens.at(-1).arquivo}`),
      h('div', { class: 'dica' }, `Arquivo: ${plano.nomeZip}`),
      h('div', { class: 'dica' }, 'Conteúdo: fotos numeradas' + (ajustes.incluirTxt ? ' + descricoes.txt' : '') + (ajustes.incluirCsv ? ' + descricoes.csv' : '') + '.')),
  );
  for (const a of plano.avisos) tela.append(h('p', { class: 'selo' }, '⚠ ' + a));
  const gerar = async () => {
    status.textContent = 'Montando o arquivo… aguarde.';
    try {
      const enc = new TextEncoder();
      const entradas = [];
      for (const it of plano.itens) {
        const foto = fotos[it.indiceOriginal];
        const blob = await db.lerBlob(foto.id);
        if (!blob) throw new Error(`A imagem da foto ${it.numero} não foi encontrada no celular.`);
        entradas.push({ nome: it.arquivo, dados: new Uint8Array(await blob.arrayBuffer()), data: new Date(foto.criadaEm) });
      }
      if (ajustes.incluirTxt) entradas.push({ nome: 'descricoes.txt', dados: enc.encode(plano.txt) });
      if (ajustes.incluirCsv) entradas.push({ nome: 'descricoes.csv', dados: enc.encode(plano.csv) });
      return new File([criarZip(entradas)], plano.nomeZip, { type: 'application/zip' });
    } finally { status.textContent = ''; }
  };
  const marcarExportada = () => db.atualizarVistoria(id, { ultimaExportacao: Date.now() });
  tela.append(
    h('div', { class: 'linha' }, h('button', { onclick: () => seguro(async () => {
      const arq = await gerar();
      const a = h('a', { href: urlDoBlob(arq), download: arq.name }); document.body.append(a); a.click(); a.remove();
      await marcarExportada();   // só marca depois de entregar o download ao Android
      avisar('Arquivo salvo na pasta Downloads do celular.');
    }) }, '⬇ Baixar ZIP')),
    h('div', { class: 'linha' }, h('button', { class: 'sec', onclick: () => seguro(async () => {
      const arq = await gerar();
      if (!(navigator.canShare && navigator.canShare({ files: [arq] }))) {
        avisar('Este navegador não consegue compartilhar arquivos. Use "Baixar ZIP".', 'aviso'); return;
      }
      try { await navigator.share({ files: [arq], title: arq.name }); }
      catch (e) {
        if (e.name === 'AbortError') { avisar('Compartilhamento cancelado. A vistoria continua como NÃO exportada.', 'aviso', 7000); return; }
        throw e;
      }
      await marcarExportada();   // só marca se o compartilhamento foi concluído
      avisar('Compartilhado.');
    }) }, '↗ Compartilhar (e-mail, Drive…)')),
    status,
  );
}

function telaAjustes() {
  limpar();
  const campos = {};
  const mk = (chave, rotulo, dica) => {
    campos[chave] = h('input', { type: 'number', inputmode: 'numeric', value: ajustes[chave], min: LIMITES[chave][0], max: LIMITES[chave][1] });
    return h('div', { class: 'premissa' }, h('label', {}, rotulo), campos[chave],
      h('div', { class: 'dica' }, `Valor sugerido: ${PADROES[chave]} (aceita ${LIMITES[chave][0]}–${LIMITES[chave][1]}). ${dica}`));
  };
  const txt = h('input', { type: 'checkbox' }); txt.checked = ajustes.incluirTxt;
  const csv = h('input', { type: 'checkbox' }); csv.checked = ajustes.incluirCsv;
  tela.append(
    h('div', { class: 'topo' }, h('button', { class: 'sec mini', onclick: () => history.back() }, '←'), h('h1', {}, 'Ajustes')),
    h('p', { class: 'dica' }, 'Estes valores são sugestões iniciais (marcados em amarelo). Mude se quiser.'),
    mk('ladoMaximoPx', 'Tamanho máximo da foto (pixels)', 'Maior = mais detalhe, mas ocupa mais espaço.'),
    mk('qualidadeJpeg', 'Qualidade da foto (%)', 'Mais alta = mais nítida e mais pesada.'),
    mk('digitosNumeracao', 'Dígitos na numeração', '3 gera 001, 002, 003…'),
    h('label', {}, txt, ' Incluir arquivo de texto (descricoes.txt)'),
    h('label', {}, csv, ' Incluir planilha (descricoes.csv)'),
    h('div', { class: 'linha' },
      h('button', { class: 'sec', onclick: () => seguro(async () => { await db.salvarAjustes({}); ajustes = { ...PADROES }; avisar('Valores sugeridos restaurados.'); telaAjustes(); }) }, 'Restaurar sugeridos'),
      h('button', { onclick: () => seguro(async () => {
        const entrada = { incluirTxt: txt.checked, incluirCsv: csv.checked };
        for (const k of Object.keys(campos)) entrada[k] = campos[k].value;
        const r = normalizarAjustes(entrada);
        await db.salvarAjustes(r.ajustes); ajustes = r.ajustes;
        if (r.avisos.length) { avisar(r.avisos.join(' '), 'aviso', 9000); telaAjustes(); } else { avisar('Ajustes salvos.'); ir('#/'); }
      }) }, 'Salvar')),
    h('h2', {}, 'Sobre'),
    h('p', { class: 'dica' }, 'Versão 0.2. Os dados ficam só neste celular. Exporte sempre ao terminar cada vistoria: limpar os dados do Chrome apaga tudo.'),
  );
}

// ---------- câmera ----------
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
  const antes = classificarEspaco(await db.espacoLivre());
  if (antes === 'critico') throw new Error('O celular está quase sem espaço. Exporte e apague vistorias antigas antes de tirar mais fotos.');
  avisar('Salvando foto…', '', 15000);
  const p = await prepararFoto(arq, ajustes);
  const foto = await db.adicionarFoto(idVistoria, { blob: p.blob, miniatura: p.miniatura });
  camera.value = '';
  if (p.aviso) avisar(p.aviso, 'aviso', 8000);
  else if (antes === 'baixo') avisar('Pouco espaço no celular. Exporte e apague vistorias antigas em breve.', 'aviso', 8000);
  else toastEl.hidden = true;
  ir(`#/f/${foto.id}`);
}));

// ---------- rotas ----------
async function rotear() {
  const vez = ++rotaAtual;
  const [, rota, id] = location.hash.split('/');
  await seguro(async () => {
    // grava a descrição antes de sair da foto; se falhar, avisa mas NÃO impede a navegação
    try { await salvarPendente(); } catch (e) { avisar(mensagemDeErro(e), 'erro', 8000); } finally { if (vez === rotaAtual) pendente = null; }
    if (vez !== rotaAtual) return;
    if (!rota) return telaLista();
    if (rota === 'nova') return telaNova();
    if (rota === 'v') return telaVistoria(id);
    if (rota === 'f') return telaFoto(id);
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
