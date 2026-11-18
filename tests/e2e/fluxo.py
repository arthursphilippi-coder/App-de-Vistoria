# Teste no navegador (Chrome simulando celular). Uso: python3 tests/e2e/fluxo.py
# Procura o Chrome do computador; se não achar, usa o que o Playwright instalou.
import http.server, threading, functools, os, shutil, zipfile, io, tempfile, base64, sys
from playwright.sync_api import sync_playwright
from PIL import Image

RAIZ = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
TMP = tempfile.mkdtemp()
SITE = os.path.join(TMP, 'site')               # cópia do projeto (assim podemos "publicar versão nova" no teste)
shutil.copytree(RAIZ, SITE, ignore=shutil.ignore_patterns('node_modules', '__pycache__'))
shutil.copy(os.path.join(RAIZ, 'tests', 'e2e', 'blank.html'), os.path.join(SITE, 'blank.html'))
URL = 'http://localhost:8765/'

def foto(nome, cor, tam=(4000, 3000)):
    p = os.path.join(TMP, nome); Image.new('RGB', tam, cor).save(p, 'JPEG'); return p
F = [foto('a.jpg', 'red'), foto('b.jpg', 'green'), foto('c.jpg', 'blue')]

class Quieto(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a, **k): pass
H = functools.partial(Quieto, directory=SITE)
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8765), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()

erros = []
def ok(msg): print('  ✔', msg)

with sync_playwright() as pw:
    chrome = shutil.which('google-chrome') or shutil.which('chromium') or shutil.which('chromium-browser')
    nav = pw.chromium.launch(executable_path=chrome, args=['--no-sandbox']) if chrome else pw.chromium.launch(args=['--no-sandbox'])

    def nova_pagina(init=None, console=True):
        ctx = nav.new_context(viewport={'width': 390, 'height': 800}, is_mobile=True, accept_downloads=True)
        if init: ctx.add_init_script(init)
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: erros.append('pageerror: ' + str(e)))
        pg.on('response', lambda r: erros.append('HTTP %d: %s' % (r.status, r.url)) if r.status >= 400 else None)
        if console: pg.on('console', lambda m: erros.append('console: ' + m.text + ' @ ' + str(m.location.get('url'))) if m.type == 'error' else None)
        return pg

    def criar_vistoria(pg, nome='Edifício Teste'):
        pg.goto(URL + 'index.html')
        pg.get_by_text('+ Nova vistoria').click()
        pg.fill('main input >> nth=0', nome); pg.fill('main input >> nth=1', 'Rua A, 1')
        pg.get_by_role('button', name='Criar').click()
        pg.get_by_role('button', name='📷 Tirar foto').wait_for()

    def tirar(pg, arquivo, botao='📷 Tirar foto'):
        with pg.expect_file_chooser() as fc:
            pg.get_by_role('button', name=botao).click()
        fc.value.set_files(arquivo)
        pg.wait_for_selector('textarea')

    def baixar_zip(pg):
        pg.get_by_text('📦 Exportar').click(); pg.wait_for_selector('text=Baixar ZIP')
        with pg.expect_download() as dl: pg.get_by_text('Baixar ZIP').click()
        caminho = os.path.join(TMP, 'saida%d.zip' % len(os.listdir(TMP))); dl.value.save_as(caminho)
        z = zipfile.ZipFile(caminho); assert z.testzip() is None
        return z

    # ===== 1. Fluxo principal =====
    print('1. Fluxo principal (3 fotos, 1 sem descrição, recarregar, reordenar, exportar)')
    pg = nova_pagina(); criar_vistoria(pg)
    tirar(pg, F[0]); pg.fill('textarea', 'Fissura horizontal na parede da sala')
    with pg.expect_file_chooser() as fc: pg.get_by_text('Salvar e tirar próxima foto').click()
    fc.value.set_files(F[1]); pg.wait_for_selector('textarea')
    with pg.expect_file_chooser() as fc: pg.get_by_text('Salvar e tirar próxima foto').click()
    fc.value.set_files(F[2]); pg.wait_for_selector('textarea')
    pg.fill('textarea', 'Infiltração; "mancha" no teto'); pg.get_by_text('Salvar e terminar').click()
    pg.wait_for_selector('text=Fotos (3)')
    assert pg.locator('text=sem descrição').count() == 1
    pg.reload(); pg.wait_for_selector('text=Fotos (3)')
    pg.get_by_text('▲ Subir').nth(2).click(); pg.wait_for_timeout(300)
    z = baixar_zip(pg)
    assert z.namelist() == ['001.jpg', '002.jpg', '003.jpg', 'descricoes.txt', 'descricoes.csv'], z.namelist()
    txt = z.read('descricoes.txt').decode()
    assert txt.index('Fissura') < txt.index('Infiltração') < txt.index('(sem descrição)')
    im = [Image.open(io.BytesIO(z.read(n))).convert('RGB') for n in ('001.jpg', '002.jpg', '003.jpg')]
    assert max(im[0].size) == 1920
    px = [i.getpixel((10, 10)) for i in im]
    assert px[0][0] > 200 and px[1][2] > 200 and px[2][1] > 100, px
    ok('ordem, descrições, redução a 1920 px e ZIP válido')

    # ===== 2. (item 1) descrição não se perde =====
    print('2. Descrição grava sozinha (botão Voltar do Android, fechar a aba)')
    pg = nova_pagina(); criar_vistoria(pg); tirar(pg, F[0])
    pg.fill('textarea', 'texto digitado e voltei pelo botão do Android')
    pg.go_back(); pg.wait_for_selector('text=Fotos (1)')
    assert 'texto digitado e voltei' in pg.inner_text('.cartao .item .txt')
    ok('botão Voltar mantém a descrição')
    pg.locator('.item').first.click(); pg.wait_for_selector('textarea')
    pg.fill('textarea', 'só digitei e esperei'); pg.wait_for_timeout(900)    # sem tocar em nada
    pg.reload(); pg.wait_for_selector('textarea')
    assert pg.input_value('textarea') == 'só digitei e esperei'
    ok('gravação automática depois de parar de digitar')
    pg.fill('textarea', 'escondi o app'); pg.evaluate("window.dispatchEvent(new Event('pagehide'))"); pg.wait_for_timeout(300)
    pg.reload(); pg.wait_for_selector('textarea')
    assert pg.input_value('textarea') == 'escondi o app'
    ok('gravação ao sair/esconder o app')

    # ===== 3. (item 2) "exportada" só quando exportou de verdade =====
    print('3. Estado "exportada"')
    pg = nova_pagina(); criar_vistoria(pg); tirar(pg, F[0]); pg.fill('textarea', 'a'); pg.get_by_text('Salvar e terminar').click()
    pg.wait_for_selector('text=Fotos (1)')
    pg.evaluate("() => { navigator.canShare = () => true; navigator.share = () => Promise.reject(Object.assign(new Error('x'), {name:'AbortError'})); }")
    pg.get_by_text('📦 Exportar').click(); pg.get_by_text('↗ Compartilhar').click()
    pg.wait_for_selector('text=Compartilhamento cancelado')
    pg.go_back(); pg.wait_for_selector('text=Fotos (1)')
    assert 'ainda não exportadas' in pg.inner_text('main'), 'cancelar o compartilhamento NÃO pode contar como exportado'
    ok('compartilhamento cancelado continua "não exportada"')
    pg.evaluate("() => { navigator.share = () => Promise.resolve(); }")
    pg.get_by_text('📦 Exportar').click(); pg.get_by_text('↗ Compartilhar').click(); pg.wait_for_selector('text=Compartilhado.')
    pg.go_back(); pg.wait_for_selector('text=Fotos (1)')
    assert 'ainda não exportadas' not in pg.inner_text('main')
    ok('compartilhamento concluído marca como exportada')
    pg.locator('.item').first.click(); pg.fill('textarea', 'mudei depois de exportar'); pg.wait_for_timeout(800)
    pg.go_back(); pg.wait_for_selector('text=Fotos (1)')
    assert 'ainda não exportadas' in pg.inner_text('main')
    ok('alterar depois de exportar volta a "não exportada"')
    tirar(pg, F[1]); pg.get_by_text('Salvar e terminar').click(); pg.wait_for_selector('text=Fotos (2)')
    pg.goto(URL + 'index.html#/'); pg.wait_for_selector('text=Minhas vistorias')
    assert 'não exportada' in pg.inner_text('main')
    ok('foto nova também volta a "não exportada" (visto na lista)')
    pg.locator('.cartao.clic').first.click(); z = baixar_zip(pg)
    pg.go_back(); pg.wait_for_selector('text=Fotos (2)')
    assert 'ainda não exportadas' not in pg.inner_text('main')
    ok('"Baixar ZIP" marca como exportada')

    # ===== 4. (item 4) CSV seguro =====
    print('4. CSV seguro')
    pg = nova_pagina(); criar_vistoria(pg); tirar(pg, F[0]); pg.fill('textarea', '=HYPERLINK("http://x","clique")')
    pg.get_by_text('Salvar e terminar').click(); pg.wait_for_selector('text=Fotos (1)')
    z = baixar_zip(pg); csv = z.read('descricoes.csv').decode('utf-8-sig'); print('   ', csv.splitlines()[1])
    assert ";\"'=HYPERLINK" in csv
    ok('descrição que começa com "=" sai neutralizada no CSV')

    # ===== 5. (itens 3 e 5) lista leve + migração do banco antigo =====
    print('5. Banco: lista não carrega fotos cheias; migração da versão antiga')
    jpg = io.BytesIO(); Image.new('RGB', (300, 200), 'orange').save(jpg, 'JPEG'); b64 = base64.b64encode(jpg.getvalue()).decode()
    pg = nova_pagina(init="window.__leituras=[]; for (const C of [IDBObjectStore, IDBIndex]) { const g = C.prototype.getAll; C.prototype.getAll = function(...a){ window.__leituras.push(this.name); return g.apply(this, a); } }")
    pg.goto(URL + 'blank.html')
    pg.evaluate("""async (b64) => {
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      await new Promise((ok, err) => {
        const r = indexedDB.open('vistoria-app', 1);
        r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('vistorias', {keyPath:'id'});
          const f = d.createObjectStore('fotos', {keyPath:'id'}); f.createIndex('porVistoria', 'vistoriaId'); d.createObjectStore('ajustes', {keyPath:'chave'}); };
        r.onsuccess = () => { const d = r.result; const tx = d.transaction(['vistorias','fotos'], 'readwrite');
          tx.objectStore('vistorias').put({id:'v1', nome:'Vistoria antiga', endereco:'', criadaEm:1, proximaOrdem:2, ultimaExportacao:null});
          tx.objectStore('fotos').put({id:'f1', vistoriaId:'v1', ordem:1, criadaEm:2, descricao:'foto da versão 1',
            blob:new Blob([bytes],{type:'image/jpeg'}), miniatura:new Blob([bytes],{type:'image/jpeg'})});
          tx.oncomplete = () => { d.close(); ok(); }; };
        r.onerror = () => err(r.error);
      });
    }""", b64)
    pg.goto(URL + 'index.html'); pg.wait_for_selector('text=Vistoria antiga')
    assert '1 foto(s)' in pg.inner_text('main')
    pg.locator('.cartao.clic').first.click(); pg.wait_for_selector('text=foto da versão 1')
    z = baixar_zip(pg)
    assert z.read('001.jpg') == jpg.getvalue(), 'a foto migrada deve sair idêntica'
    ok('banco antigo (v1) migrado: foto, descrição e exportação intactas')
    lidas = pg.evaluate('window.__leituras')
    assert 'blobs' not in lidas and 'fotos' not in lidas, lidas   # só índices por vistoria; nunca a tabela inteira nem as fotos cheias
    ok('lista e tela da vistoria não leram as fotos cheias: %s' % sorted(set(lidas)))

    # ===== 6. (item 7) tela antiga não aparece por cima =====
    print('6. Navegação rápida')
    pg = nova_pagina(); criar_vistoria(pg); tirar(pg, F[0]); pg.get_by_text('Salvar e terminar').click(); pg.wait_for_selector('text=Fotos (1)')
    for _ in range(5):
        pg.evaluate("() => { const h = location.hash; location.hash = '#/ajustes'; location.hash = '#/'; location.hash = h; location.hash = '#/'; }")
    pg.wait_for_selector('text=Minhas vistorias'); pg.wait_for_timeout(500)
    assert 'Fotos (' not in pg.inner_text('main') and 'Ajustes' not in pg.inner_text('h1')
    ok('depois de trocar de tela várias vezes seguidas, fica a última')

    # ===== 7. (itens 8 e 9) pouco espaço, erro de gravação, foto que não é JPEG =====
    print('7. Erros e falta de espaço')
    pg = nova_pagina(init="window.__quota = null; const e = navigator.storage.estimate.bind(navigator.storage); navigator.storage.estimate = async () => window.__quota || e();")
    criar_vistoria(pg)
    pg.evaluate("window.__quota = {quota: 1000000, usage: 0}")          # ~1 MB livre
    with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='📷 Tirar foto').click()
    fc.value.set_files(F[0]); pg.wait_for_selector('text=quase sem espaço')
    assert 'Fotos (0)' in pg.inner_text('main'); ok('espaço crítico: avisa e não tenta gravar')
    pg.evaluate("window.__quota = {quota: 20000000, usage: 0}")         # ~20 MB livre
    tirar(pg, F[0]); pg.wait_for_selector('text=Pouco espaço'); ok('pouco espaço: grava e avisa')
    pg.get_by_text('Salvar e terminar').click(); pg.wait_for_selector('text=Fotos (1)')
    pg.evaluate("window.__quota = null")
    pg.evaluate("() => { IDBObjectStore.prototype.add = function(){ throw new DOMException('cheio', 'QuotaExceededError'); }; }")
    with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='📷 Tirar foto').click()
    fc.value.set_files(F[1]); pg.wait_for_selector('text=sem espaço para guardar')
    assert pg.get_by_role('button', name='📷 Tirar foto').is_visible(); ok('erro de gravação (cota): mensagem clara e o app continua funcionando')

    lixo = os.path.join(TMP, 'quebrada.png'); open(lixo, 'wb').write(b'isto nao e uma imagem')
    pg = nova_pagina(console=False); criar_vistoria(pg); tirar(pg, lixo)
    pg.wait_for_selector('text=Não consegui reduzir'); pg.get_by_text('Salvar e terminar').click(); pg.wait_for_selector('text=Fotos (1)')
    assert 'sem prévia' in pg.inner_text('main')
    pg.get_by_text('📦 Exportar').click(); pg.wait_for_selector('text=não estão em JPEG')
    with pg.expect_download() as dl: pg.get_by_text('Baixar ZIP').click()
    caminho = os.path.join(TMP, 'q.zip'); dl.value.save_as(caminho)
    assert zipfile.ZipFile(caminho).namelist()[0] == '001.png'
    ok('foto não decodificável: guarda a original uma vez, mostra "sem prévia", exporta com a extensão certa e avisa')

    pg = nova_pagina(init="Object.defineProperty(window, 'indexedDB', {get: () => undefined, configurable: true});", console=False)
    pg.goto(URL + 'index.html'); pg.wait_for_selector('#aviso-topo:not([hidden])')
    assert 'NÃO serão guardadas' in pg.inner_text('#aviso-topo'); ok('sem armazenamento no navegador: aviso no topo, sem travar')

    # ===== 8. (item 6) versão nova chega sem mexer no sw.js + offline =====
    print('8. Service worker: atualização e uso sem internet')
    ctx = nav.new_context(viewport={'width': 390, 'height': 800}, is_mobile=True)
    pg = ctx.new_page(); pg.goto(URL + 'index.html'); pg.wait_for_selector('text=Minhas vistorias')
    pg.evaluate("navigator.serviceWorker.ready.then(() => true)")       # espera o service worker ficar ativo
    pg.wait_for_timeout(800); pg.reload(); pg.wait_for_function("navigator.serviceWorker.controller !== null"); pg.wait_for_timeout(600)
    with open(os.path.join(SITE, 'style.css'), 'a') as f: f.write('\n/* MARCADOR-VERSAO-NOVA */\n')
    ler = "fetch('style.css').then(r => r.text()).then(t => t.includes('MARCADOR-VERSAO-NOVA'))"
    primeira = pg.evaluate(ler); pg.wait_for_timeout(800); segunda = pg.evaluate(ler)
    print('    1ª leitura (cache):', primeira, '| 2ª leitura (já atualizado):', segunda)
    assert segunda, 'a versão nova deveria aparecer sem alterar o sw.js'
    ok('arquivo novo publicado aparece sozinho na abertura seguinte')
    ctx.set_offline(True); pg.reload(); pg.wait_for_selector('text=Minhas vistorias')
    ok('abre sem internet'); ctx.set_offline(False)

    nav.close()
srv.shutdown()
# erros que PROVOCAMOS de propósito no item 7 (o app os registra no console e mostra aviso na tela)
ESPERADOS = ('quase sem espaço', 'QuotaExceededError: cheio')
inesperados = [e for e in erros if not any(x in e for x in ESPERADOS)]
print('ERROS INESPERADOS NO CONSOLE/PÁGINA:', inesperados)
assert not inesperados, inesperados
print('E2E OK')
