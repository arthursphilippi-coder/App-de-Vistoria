// Fonte de dados: guarda tudo no celular (IndexedDB). Para trocar por outra fonte no futuro
// (ex.: nuvem), basta criar outro arquivo com as mesmas funções exportadas.
//
// Tabelas (v2):
//   vistorias – dados da vistoria
//   fotos     – dados leves de cada foto (descrição, ordem, miniatura)
//   blobs     – a foto em tamanho cheio (separada para listas ficarem leves)
//   ajustes   – premissas

const NOME_BANCO = 'vistoria-app';
const VERSAO = 2;
let _db = null;

function abrir() {
  if (_db) return Promise.resolve(_db);
  return new Promise((ok, erro) => {
    if (!globalThis.indexedDB) return erro(new Error('Este navegador não permite guardar dados. Use o Chrome atualizado.'));
    const req = indexedDB.open(NOME_BANCO, VERSAO);
    req.onupgradeneeded = (ev) => {
      const db = req.result;
      const tx = req.transaction;
      const antiga = ev.oldVersion;
      if (antiga < 1) {
        db.createObjectStore('vistorias', { keyPath: 'id' });
        const fotos = db.createObjectStore('fotos', { keyPath: 'id' });
        fotos.createIndex('porVistoria', 'vistoriaId');
        db.createObjectStore('ajustes', { keyPath: 'chave' });
      }
      if (antiga < 2) {
        const blobs = db.createObjectStore('blobs', { keyPath: 'id' });
        if (antiga >= 1) {
          // migração: tira a foto cheia da tabela "fotos" e põe em "blobs"
          tx.objectStore('fotos').openCursor().onsuccess = (e) => {
            const c = e.target.result;
            if (!c) return;
            const { blob, ...resto } = c.value;
            if (blob) {
              blobs.put({ id: resto.id, blob });
              c.update({ ...resto, tipo: blob.type || 'image/jpeg' });
            }
            c.continue();
          };
        }
      }
    };
    req.onsuccess = () => { _db = req.result; _db.onversionchange = () => { _db.close(); _db = null; }; ok(_db); };
    req.onerror = () => erro(new Error('Não consegui abrir o armazenamento do celular.'));
    req.onblocked = () => erro(new Error('Feche outras abas do app e tente de novo.'));
  });
}

function pedido(req) {
  return new Promise((ok, erro) => { req.onsuccess = () => ok(req.result); req.onerror = () => erro(req.error); });
}
function fimTransacao(tx) {
  return new Promise((ok, erro) => {
    tx.oncomplete = () => ok();
    tx.onerror = () => erro(tx.error);
    tx.onabort = () => erro(tx.error || new Error('Gravação cancelada.'));
  });
}
const novoId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);

/** Marca a vistoria como alterada agora (usado para saber se a exportação ficou desatualizada). */
async function tocar(tx, vistoriaId) {
  const st = tx.objectStore('vistorias');
  const v = await pedido(st.get(vistoriaId));
  if (v) st.put({ ...v, alteradaEm: Date.now() });
}

export async function espacoLivre() {
  try {
    if (!navigator.storage || !navigator.storage.estimate) return null;
    const { quota, usage } = await navigator.storage.estimate();
    if (!Number.isFinite(quota) || !Number.isFinite(usage)) return null;
    return quota - usage;
  } catch { return null; }
}

/** Para diagnóstico na tela Ajustes. */
export async function infoArmazenamento() {
  try {
    const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : {};
    const persistente = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null;
    return { usado: est.usage ?? null, cota: est.quota ?? null, persistente };
  } catch { return { usado: null, cota: null, persistente: null }; }
}

export async function listarVistorias() {
  const db = await abrir();
  const tx = db.transaction(['vistorias', 'fotos']);
  const todas = await pedido(tx.objectStore('vistorias').getAll());
  const idx = tx.objectStore('fotos').index('porVistoria');
  const contagens = await Promise.all(todas.map((v) => pedido(idx.count(v.id)))); // só conta; não carrega fotos
  return todas.map((v, i) => ({ ...v, totalFotos: contagens[i] })).sort((a, b) => b.criadaEm - a.criadaEm);
}

export async function obterVistoria(id) {
  const db = await abrir();
  return (await pedido(db.transaction('vistorias').objectStore('vistorias').get(id))) || null;
}

export async function criarVistoria({ nome, endereco, cliente = null, areaM2 = null, tipoDocumento = null, responsavel = null }) {
  const db = await abrir();
  const agora = Date.now();
  const v = { id: novoId(), nome: (nome || '').trim(), endereco: (endereco || '').trim(), cliente, areaM2, tipoDocumento, responsavel, criadaEm: agora, alteradaEm: agora, proximaOrdem: 1, ultimaExportacao: null };
  const tx = db.transaction('vistorias', 'readwrite');
  tx.objectStore('vistorias').add(v);
  await fimTransacao(tx);
  return v;
}

export async function atualizarVistoria(id, campos) {
  const db = await abrir();
  const tx = db.transaction('vistorias', 'readwrite');
  const st = tx.objectStore('vistorias');
  const atual = await pedido(st.get(id));
  if (!atual) { tx.abort(); throw new Error('Vistoria não encontrada.'); }
  st.put({ ...atual, ...campos, id });
  await fimTransacao(tx);
}

export async function apagarVistoria(id) {
  const db = await abrir();
  const tx = db.transaction(['vistorias', 'fotos', 'blobs'], 'readwrite');
  tx.objectStore('vistorias').delete(id);
  const chaves = await pedido(tx.objectStore('fotos').index('porVistoria').getAllKeys(id));
  for (const k of chaves) { tx.objectStore('fotos').delete(k); tx.objectStore('blobs').delete(k); }
  await fimTransacao(tx);
}

/** Salva a foto NA HORA (mesmo sem descrição), já na próxima posição da sequência. */
export async function adicionarFoto(vistoriaId, { blob, miniatura = null, descricao = '', criadaEm = Date.now(), carimbada = false }) {
  const db = await abrir();
  const tx = db.transaction(['vistorias', 'fotos', 'blobs'], 'readwrite');
  const v = await pedido(tx.objectStore('vistorias').get(vistoriaId));
  if (!v) { tx.abort(); throw new Error('Vistoria não encontrada.'); }
  const id = novoId();
  const foto = { id, vistoriaId, ordem: v.proximaOrdem, criadaEm, carimbada, descricao, miniatura, tipo: (blob && blob.type) || 'image/jpeg' };
  tx.objectStore('vistorias').put({ ...v, proximaOrdem: v.proximaOrdem + 1, alteradaEm: Date.now() });
  tx.objectStore('fotos').add(foto);
  tx.objectStore('blobs').add({ id, blob });
  await fimTransacao(tx);
  return foto;
}

/** Fotos da vistoria, em ordem, SEM a foto cheia (só dados leves + miniatura). */
export async function listarFotos(vistoriaId) {
  const db = await abrir();
  const fotos = await pedido(db.transaction('fotos').objectStore('fotos').index('porVistoria').getAll(vistoriaId));
  return fotos.sort((a, b) => a.ordem - b.ordem);
}

export async function obterFoto(id) {
  const db = await abrir();
  return (await pedido(db.transaction('fotos').objectStore('fotos').get(id))) || null;
}

/** A foto em tamanho cheio. */
export async function lerBlob(id) {
  const db = await abrir();
  const r = await pedido(db.transaction('blobs').objectStore('blobs').get(id));
  return r ? r.blob : null;
}

export async function atualizarDescricao(id, descricao) {
  const db = await abrir();
  const tx = db.transaction(['fotos', 'vistorias'], 'readwrite');
  const st = tx.objectStore('fotos');
  const f = await pedido(st.get(id));
  if (!f) { tx.abort(); throw new Error('Foto não encontrada.'); }
  if (f.descricao !== descricao) {
    st.put({ ...f, descricao });
    await tocar(tx, f.vistoriaId);
  }
  await fimTransacao(tx);
}

export async function apagarFoto(id) {
  const db = await abrir();
  const tx = db.transaction(['fotos', 'blobs', 'vistorias'], 'readwrite');
  const f = await pedido(tx.objectStore('fotos').get(id));
  tx.objectStore('fotos').delete(id);
  tx.objectStore('blobs').delete(id);
  if (f) await tocar(tx, f.vistoriaId);
  await fimTransacao(tx);
}

/** Troca a posição de duas fotos (para subir/descer na sequência). */
export async function trocarOrdem(idA, idB) {
  const db = await abrir();
  const tx = db.transaction(['fotos', 'vistorias'], 'readwrite');
  const st = tx.objectStore('fotos');
  const [a, b] = await Promise.all([pedido(st.get(idA)), pedido(st.get(idB))]);
  if (!a || !b) { tx.abort(); throw new Error('Foto não encontrada.'); }
  st.put({ ...a, ordem: b.ordem });
  st.put({ ...b, ordem: a.ordem });
  await tocar(tx, a.vistoriaId);
  await fimTransacao(tx);
}

export async function lerAjustes() {
  const db = await abrir();
  const r = await pedido(db.transaction('ajustes').objectStore('ajustes').get('principal'));
  return r ? r.valores : {};
}

export async function salvarAjustes(valores) {
  const db = await abrir();
  const tx = db.transaction('ajustes', 'readwrite');
  tx.objectStore('ajustes').put({ chave: 'principal', valores });
  await fimTransacao(tx);
}
