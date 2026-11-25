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

    def criar_vistoria(pg, nome='Edifício Teste', camera='android'):
        pg.goto(URL + 'index.html')
        if camera != 'app':   # os testes antigos usam a câmera do Android (seletor de arquivo)
            pg.goto(URL + 'index.html#/ajustes')
            pg.select_option('main select', camera)
            pg.get_by_role('button', name='Salvar', exact=True).click()
            pg.get_by_text('+ Nova vistoria').wait_for()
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
        pg.get_by_text('📦 Exportar').click(); pg.get_by_role('button', name='⬇ Baixar ZIP').wait_for()
        with pg.expect_download() as dl: pg.get_by_role('button', name='⬇ Baixar ZIP').click()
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
    pg.get_by_text('📦 Exportar').click(); pg.get_by_role('button', name='↗ Compartilhar').first.click()
    pg.wait_for_selector('text=Compartilhamento cancelado')
    pg.go_back(); pg.wait_for_selector('text=Fotos (1)')
    assert 'ainda não exportadas' in pg.inner_text('main'), 'cancelar o compartilhamento NÃO pode contar como exportado'
    ok('compartilhamento cancelado continua "não exportada"')
    pg.evaluate("() => { navigator.share = () => Promise.resolve(); }")
    pg.get_by_text('📦 Exportar').click(); pg.get_by_role('button', name='↗ Compartilhar').first.click(); pg.wait_for_selector('text=Compartilhado.')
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
    pg.evaluate("window.__quota = {quota: 1000000, usage: 0}")          # estimativa: ~1 MB livre (pode estar errada!)
    tirar(pg, F[0]); pg.wait_for_selector('text=Pouco espaço guardado')
    pg.get_by_text('Salvar e terminar').click(); pg.wait_for_selector('text=Fotos (1)')
    ok('estimativa de espaço crítica: avisa, mas NUNCA bloqueia a câmera (foto foi salva)')
    pg.evaluate("window.__quota = {quota: 20000000, usage: 0}")         # ~20 MB livre
    tirar(pg, F[0]); pg.wait_for_selector('text=Pouco espaço'); ok('pouco espaço: grava e avisa')
    pg.get_by_text('Salvar e terminar').click(); pg.wait_for_selector('text=Fotos (2)')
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
    with pg.expect_download() as dl: pg.get_by_role('button', name='⬇ Baixar ZIP').click()
    caminho = os.path.join(TMP, 'q.zip'); dl.value.save_as(caminho)
    assert zipfile.ZipFile(caminho).namelist()[0] == '001.png'
    ok('foto não decodificável: guarda a original uma vez, mostra "sem prévia", exporta com a extensão certa e avisa')

    pg = nova_pagina(init="Object.defineProperty(window, 'indexedDB', {get: () => undefined, configurable: true});", console=False)
    pg.goto(URL + 'index.html'); pg.wait_for_selector('#aviso-topo:not([hidden])')
    assert 'NÃO serão guardadas' in pg.inner_text('#aviso-topo'); ok('sem armazenamento no navegador: aviso no topo, sem travar')

    # ===== 9. memória: foto grande decodificada já reduzida, com EXIF =====
    print('9. Foto grande (48 MP) com orientação EXIF')
    from PIL import Image as I
    def foto_exif(nome, tam, orient):
        im = I.new('RGB', tam, 'red'); d = I.new('RGB', (tam[0] // 2, tam[1]), 'blue'); im.paste(d, (tam[0] // 2, 0))   # esquerda vermelha, direita azul
        ex = I.Exif(); ex[0x0112] = orient
        p = os.path.join(TMP, nome); im.save(p, 'JPEG', quality=80, exif=ex); return p
    grande6 = foto_exif('g6.jpg', (8000, 6000), 6)     # EXIF 6: gira 90° horário -> esquerda vira TOPO
    grande8 = foto_exif('g8.jpg', (8000, 6000), 8)     # EXIF 8: gira 90° anti-horário -> esquerda vira BASE
    pequena = foto_exif('p1.jpg', (600, 400), 1)
    espiao = "window.__bmp = []; const o = window.createImageBitmap; window.createImageBitmap = async function(...a) { const r = await o.apply(this, a); window.__bmp.push([r.width, r.height]); return r; };"
    pg = nova_pagina(init=espiao); criar_vistoria(pg)
    tirar(pg, grande6); pg.get_by_text('Salvar e tirar próxima foto').click() if False else None
    pg.get_by_text('Salvar e terminar').click(); pg.wait_for_selector('text=Fotos (1)')
    tirar(pg, grande8); pg.get_by_text('Salvar e terminar').click(); pg.wait_for_selector('text=Fotos (2)')
    tirar(pg, pequena); pg.get_by_text('Salvar e terminar').click(); pg.wait_for_selector('text=Fotos (3)')
    z = baixar_zip(pg)
    i6, i8, ip = [Image.open(io.BytesIO(z.read(n))).convert('RGB') for n in ('001.jpg', '002.jpg', '003.jpg')]
    print('    tamanhos finais:', i6.size, i8.size, ip.size, '| decodificações pedidas ao navegador:', pg.evaluate('window.__bmp'))
    assert i6.size == (1440, 1920) and i8.size == (1440, 1920), 'fotos de lado devem sair em pé, 1440x1920'
    assert ip.size == (600, 400), 'foto pequena não pode ser ampliada'
    assert i6.getpixel((720, 15))[0] > 180 and i6.getpixel((720, 1900))[2] > 180, 'EXIF 6: vermelho em cima, azul embaixo'
    assert i8.getpixel((720, 15))[2] > 180 and i8.getpixel((720, 1900))[0] > 180, 'EXIF 8: azul em cima, vermelho embaixo'
    ok('orientação EXIF respeitada (6 e 8) e foto pequena preservada')
    grandes = [b for b in pg.evaluate('window.__bmp') if max(b) > 2600]
    assert not grandes, 'o navegador decodificou a foto inteira: %s' % grandes
    ok('nenhuma foto foi decodificada em tamanho cheio (máx. 1920x1920 na memória; era 8000x6000)')

    # ===== 10. compartilhar no estilo do Chrome (imagem e texto sim; ZIP não) =====
    print('10. Compartilhar fotos + textos')
    chrome_like = """() => {
      window.__share = null; window.__click = 0;
      document.addEventListener('click', () => { window.__click = performance.now(); }, true);
      navigator.canShare = (d) => !!d.files && d.files.length > 0 && d.files.every(f => /^(image|text)\\//.test(f.type));   // application/zip NÃO passa
      navigator.share = (d) => { window.__share = {nomes: d.files.map(f => f.name), tipos: d.files.map(f => f.type), t: performance.now()}; return Promise.resolve(); };
    }"""
    pg = nova_pagina(); criar_vistoria(pg)
    tirar(pg, F[0]); pg.fill('textarea', 'um'); pg.get_by_text('Salvar e tirar próxima foto').click() if False else None
    pg.get_by_text('Salvar e terminar').click(); pg.wait_for_selector('text=Fotos (1)')
    tirar(pg, F[1]); pg.fill('textarea', 'dois'); pg.get_by_text('Salvar e terminar').click(); pg.wait_for_selector('text=Fotos (2)')
    pg.evaluate(chrome_like)
    pg.get_by_text('📦 Exportar').click(); pg.get_by_role('button', name='⬇ Baixar ZIP').wait_for()
    pg.get_by_text('↗ Compartilhar 4 arquivos').click(); pg.wait_for_selector('text=Compartilhado.')
    c = pg.evaluate('window.__share'); print('    compartilhou:', c['nomes'], c['tipos'])
    assert c['nomes'] == ['001.jpg', '002.jpg', 'descricoes.txt', 'descricoes.csv']
    assert c['t'] - pg.evaluate('window.__click') < 100, 'o share precisa sair NA HORA do toque (senão o Android recusa)'
    ok('fotos numeradas + textos compartilhados, sem ZIP, imediatamente após o toque')
    pg.go_back(); pg.wait_for_selector('text=Fotos (2)')
    assert 'ainda não exportadas' not in pg.inner_text('main'); ok('conta como exportada')

    pg.evaluate("() => { navigator.canShare = (d) => d.files.every(f => f.type.startsWith('image/')); }")   # só imagens
    pg.get_by_text('📦 Exportar').click(); pg.wait_for_selector('text=Compartilhar 2 arquivos'); ok('se o Android só aceita imagens, compartilha só as fotos')
    pg.evaluate("() => { navigator.canShare = () => false; }")
    pg.go_back(); pg.wait_for_selector('text=Fotos (2)'); pg.get_by_text('📦 Exportar').click(); pg.get_by_role('button', name='⬇ Baixar ZIP').wait_for()
    assert pg.get_by_role('button', name='↗ Compartilhar').count() == 0 and 'app Arquivos' in pg.inner_text('main')
    ok('sem suporte: esconde o botão e explica o caminho Arquivos → Downloads')

    pg = nova_pagina(console=False); criar_vistoria(pg); tirar(pg, F[0]); pg.get_by_text('Salvar e terminar').click(); pg.wait_for_selector('text=Fotos (1)')
    pg.evaluate("() => { navigator.canShare = () => true; navigator.share = () => Promise.reject(Object.assign(new Error('Must be handling a user gesture'), {name: 'NotAllowedError'})); }")
    pg.get_by_text('📦 Exportar').click(); pg.get_by_role('button', name='↗ Compartilhar').first.click(); pg.wait_for_selector('text=O Android não permitiu')
    pg.go_back(); pg.wait_for_selector('text=Fotos (1)')
    assert 'ainda não exportadas' in pg.inner_text('main'); ok('recusa do Android: mensagem em português e NÃO marca como exportada')

    # ===== 11. Câmera dentro do app (câmera falsa do Chrome) =====
    print('11. Câmera dentro do app')
    cam_nav = pw.chromium.launch(executable_path=chrome, args=['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']) if chrome else pw.chromium.launch(args=['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
    espiao = """
      window.__pedidos = []; window.__fluxos = [];
      const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (c) => { window.__pedidos.push(JSON.stringify(c.video.facingMode)); const s = await orig(c); window.__fluxos.push(s); return s; };
    """
    ctx = cam_nav.new_context(viewport={'width': 390, 'height': 800}, is_mobile=True, permissions=['camera'])
    ctx.add_init_script(espiao)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: erros.append('pageerror: ' + str(e)))
    pg.on('console', lambda m: erros.append('console: ' + m.text) if m.type == 'error' else None)
    criar_vistoria(pg, 'Câmera interna', camera='app')
    pg.get_by_role('button', name='📷 Tirar foto').click()
    pg.wait_for_selector('.cam-disparo:not([disabled])')
    pedidos = pg.evaluate('window.__pedidos'); assert '{"exact":"environment"}' in pedidos[0], pedidos
    ok('abre a câmera pedindo a lente traseira EXATA: %s' % pedidos)
    for i in range(3):
        pg.wait_for_selector('.cam-disparo:not([disabled])'); pg.click('.cam-disparo')
        pg.wait_for_selector('.cam-revisao textarea'); pg.fill('.cam-revisao textarea', 'foto %d' % (i + 1)) if i != 1 else None
        if i == 2: pg.get_by_role('button', name='Salvar e terminar').click()
        else: pg.get_by_role('button', name='✔ Salvar e tirar próxima foto').click(); pg.wait_for_selector('.cam-revisao', state='hidden')
    pg.wait_for_selector('text=Fotos (3)')
    ok('3 fotos seguidas sem sair da câmera; a 2ª sem descrição')
    n_pedidos = sum('exact' in p for p in pg.evaluate('window.__pedidos'))   # a câmera falsa não tem lente: 'exata' falha e a 'preferida' é usada
    assert n_pedidos == 1, n_pedidos; ok('a câmera foi aberta UMA vez só para as 3 fotos (não reabre a cada foto)')
    vivos = pg.evaluate("window.__fluxos.flatMap(s => s.getTracks()).filter(t => t.readyState === 'live').length")
    assert vivos == 0, vivos; ok('ao sair da tela da câmera, a câmera é desligada')
    txt = pg.inner_text('main'); assert 'foto 1' in txt and 'foto 3' in txt and txt.index('foto 1') < txt.index('foto 3'); ok('descrições salvas na ordem')
    # foto tem tamanho/formato certos
    z = None
    pg.get_by_text('📦 Exportar').click(); pg.get_by_role('button', name='⬇ Baixar ZIP').wait_for()
    with pg.expect_download() as dl: pg.get_by_role('button', name='⬇ Baixar ZIP').click()
    caminho = os.path.join(TMP, 'cam.zip'); dl.value.save_as(caminho); z = zipfile.ZipFile(caminho)
    nomes = sorted(n for n in z.namelist() if n.endswith('.jpg')); assert nomes == ['001.jpg', '002.jpg', '003.jpg'] or [n.split('/')[-1] for n in nomes] == ['001.jpg', '002.jpg', '003.jpg'], nomes
    im = Image.open(io.BytesIO(z.read(nomes[0]))); assert im.format == 'JPEG' and max(im.size) <= 1920 and min(im.size) > 100, im.size
    ok('ZIP com 3 fotos JPEG válidas (%dx%d)' % im.size)
    # ligar de novo após esconder/voltar o app
    pg.go_back(); pg.wait_for_selector('text=Fotos (3)')
    pg.get_by_role('button', name='📷 Tirar foto').click(); pg.wait_for_selector('.cam-disparo:not([disabled])')
    pg.evaluate("Object.defineProperty(document, 'hidden', {value: true, configurable: true}); document.dispatchEvent(new Event('visibilitychange'))")
    pg.wait_for_function("window.__fluxos.flatMap(s => s.getTracks()).every(t => t.readyState === 'ended')")
    pg.evaluate("Object.defineProperty(document, 'hidden', {value: false, configurable: true}); document.dispatchEvent(new Event('visibilitychange'))")
    pg.wait_for_selector('.cam-disparo:not([disabled])'); ok('esconder o app desliga a câmera; voltar religa')
    # botão Voltar do Android fecha a câmera
    pg.go_back(); pg.wait_for_selector('text=Fotos (3)')
    assert pg.evaluate("window.__fluxos.flatMap(s => s.getTracks()).every(t => t.readyState === 'ended')"); ok('botão Voltar desliga a câmera')
    ctx.close()

    # permissão negada -> mensagem + reserva (câmera do Android)
    ctx = nav.new_context(viewport={'width': 390, 'height': 800}, is_mobile=True)
    ctx.add_init_script("navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('x'), {name: 'NotAllowedError'}));")
    pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append('pageerror: ' + str(e)))
    criar_vistoria(pg, 'Sem permissão', camera='app')
    pg.get_by_role('button', name='📷 Tirar foto').click(); pg.wait_for_selector('.cam-erro:not([hidden])')
    assert 'bloqueada' in pg.inner_text('.cam-erro'); ok('permissão negada: mensagem clara em português')
    with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Usar a câmera do Android').click()
    fc.value.set_files(F[0]); pg.wait_for_selector('textarea'); ok('botão "Usar a câmera do Android" funciona como reserva')
    ctx.close()

    # "exata" recusada -> aceita preferida; só frontal -> recusa
    ctx = nav.new_context(viewport={'width': 390, 'height': 800}, is_mobile=True)
    ctx.add_init_script("""navigator.mediaDevices.getUserMedia = async (c) => { if (c.video.facingMode.exact) throw Object.assign(new Error('x'), {name:'OverconstrainedError'});
      return { getTracks: () => [{ stop() {} }], getVideoTracks: () => [{ getSettings: () => ({ facingMode: 'user' }) }] }; };""")
    pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append('pageerror: ' + str(e)))
    criar_vistoria(pg, 'Só frontal', camera='app')
    pg.get_by_role('button', name='📷 Tirar foto').click(); pg.wait_for_selector('.cam-erro:not([hidden])')
    assert 'câmera da frente' in pg.inner_text('.cam-erro'); ok('aparelho que só entrega a frontal: não usa, avisa e oferece a câmera do Android')
    ctx.close(); cam_nav.close()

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
