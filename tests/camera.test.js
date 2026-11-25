import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirTraseira, restricoes, ladoDoVideo } from '../js/camera.js';
import { mensagemCamera } from '../js/mensagens.js';
import { normalizarAjustes, PADROES } from '../js/config.js';

const nomeErro = (n) => Object.assign(new Error(n), { name: n });
const fakeStream = (lente) => ({ parado: 0, getTracks() { return [{ stop: () => { this.parado++; } }]; }, getVideoTracks() { return [{ getSettings: () => ({ facingMode: lente }) }]; } });

test('pede lente traseira EXATA primeiro', async () => {
  const pedidos = [];
  const md = { getUserMedia: async (c) => { pedidos.push(c); return fakeStream('environment'); } };
  const r = await abrirTraseira(md, 1920);
  assert.equal(r.exata, true);
  assert.deepEqual(pedidos[0].video.facingMode, { exact: 'environment' });
  assert.equal(pedidos.length, 1);
});
test('se "exata" não existe, tenta "preferida" e aceita se não for frontal', async () => {
  const pedidos = [];
  const md = { getUserMedia: async (c) => { pedidos.push(c); if (c.video.facingMode.exact) throw nomeErro('OverconstrainedError'); return fakeStream('environment'); } };
  const r = await abrirTraseira(md, 1920);
  assert.equal(r.exata, false);
  assert.deepEqual(pedidos[1].video.facingMode, { ideal: 'environment' });
});
test('se só abrir a frontal, recusa e encerra a câmera', async () => {
  const st = fakeStream('user'); st.parado = 0;
  const md = { getUserMedia: async (c) => { if (c.video.facingMode.exact) throw nomeErro('OverconstrainedError'); return st; } };
  await assert.rejects(abrirTraseira(md, 1920), { name: 'SoFrontal' });
  assert.equal(st.parado, 1);
});
test('permissão negada não tenta de novo e vira mensagem clara', async () => {
  let n = 0;
  const md = { getUserMedia: async () => { n++; throw nomeErro('NotAllowedError'); } };
  await assert.rejects(abrirTraseira(md, 1920), { name: 'NotAllowedError' });
  assert.equal(n, 1);
  assert.match(mensagemCamera(nomeErro('NotAllowedError')), /bloqueada/);
  assert.match(mensagemCamera(nomeErro('NotReadableError')), /outro aplicativo/);
  assert.match(mensagemCamera(new Error('x')), /câmera do Android/);
});
test('sem suporte a câmera no navegador', async () => {
  await assert.rejects(abrirTraseira(undefined, 1920), { name: 'NotSupportedError' });
});
test('lado do vídeo fica entre 1280 e 3840', () => {
  assert.equal(ladoDoVideo(640), 1280); assert.equal(ladoDoVideo(1920), 1920); assert.equal(ladoDoVideo(4000), 3840); assert.equal(ladoDoVideo('x'), 1920);
  assert.equal(restricoes(1920, true).audio, false);
});
test('ajuste de câmera: padrão "app", aceita "android", recusa lixo', () => {
  assert.equal(PADROES.camera, 'app');
  assert.equal(normalizarAjustes({ camera: 'android' }).ajustes.camera, 'android');
  const r = normalizarAjustes({ camera: 'frontal' });
  assert.equal(r.ajustes.camera, 'app'); assert.equal(r.avisos.length, 1);
});
