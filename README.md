# App de Vistoria (versão 0.2.2)

App para o celular Android: **toca → abre a câmera → tira a foto → ela aparece na tela → você digita a descrição (ou não) → próxima foto.**
No fim, **exporta** um arquivo ZIP com as fotos numeradas (001.jpg, 002.jpg…) e as descrições na mesma ordem.

Uso pessoal, 1 pessoa. Tudo fica **só no seu celular** (nenhuma foto vai para a internet).

---

## 1. Como colocar no seu celular (uma vez só)

O Android só abre a câmera de um app instalável se ele estiver num endereço seguro (https). Por isso você publica a pasta grátis e abre o link no celular. **Suas fotos não vão para lá** — só o programa fica online.

### Opção A – Netlify Drop (mais fácil, sem programar)
1. No computador, **extraia** este .zip (botão direito → Extrair tudo).
2. Abra https://app.netlify.com/drop no navegador.
3. **Arraste a pasta `vistoria-app`** (a que tem o arquivo `index.html`) para a página.
4. Aparece um endereço (ex.: `https://nome-aleatorio.netlify.app`). **Crie uma conta grátis** quando pedir, para o endereço não expirar. Anote o endereço.

### Opção B – GitHub Pages (grátis, mais passos)
1. Crie conta em https://github.com → "New repository" (nome: `vistoria`) → "Add file → Upload files" → envie TODO o conteúdo da pasta.
2. Settings → Pages → Branch: `main` / pasta `/ (root)` → Save.
3. Espere 1–2 minutos; o endereço aparece nessa mesma tela.

### Instalar no Android
1. No celular, abra o **Chrome** e digite o endereço do passo anterior.
2. Toque nos **3 pontinhos (⋮)** → **"Instalar app"** (ou "Adicionar à tela inicial").
3. Pronto: aparece o ícone **Vistoria** na tela inicial. Depois da 1ª abertura, **funciona sem internet**.

---

## 2. Como usar no dia a dia
1. Abra o app → **+ Nova vistoria** → nome (e endereço, se quiser) → **Criar**.
2. **📷 Tirar foto** → a câmera abre dentro do app, **sempre a traseira** → toque no botão redondo. A foto congela, você descreve (ou não) e toca em **Salvar e tirar próxima foto**: a câmera continua aberta, sem reabrir.
3. A foto aparece parada na tela. Digite a descrição **ou deixe em branco**. A descrição **grava sozinha** enquanto você digita (o botão Voltar do Android também não perde nada).
4. **✔ Salvar e tirar próxima foto** (repete) ou **Salvar e terminar**.
5. Na lista, toque numa foto para ver/editar a descrição; **▲ Subir / ▼ Descer** muda a posição.
6. Terminou? **📦 Exportar**:
   - **⬇ Baixar ZIP**: vai para a pasta *Downloads* (funciona sempre).
   - **↗ Compartilhar N arquivos**: manda as fotos numeradas e os textos **soltos** (não em ZIP) para Drive, e-mail etc. O Chrome do Android **não deixa compartilhar arquivo ZIP**, por isso é assim. Se o seu celular não oferecer, o botão some e o app explica: abra *Arquivos → Downloads*, toque no ZIP e escolha Compartilhar.
   - Prefira Drive ou e-mail. **WhatsApp comprime as fotos e pode trocar a ordem.**
7. **Exportar não apaga nada.** Depois de conferir o ZIP, **apague a vistoria** para liberar espaço no celular.

**Dica para o Excel:** se uma descrição começar com `=`, `+`, `-` ou `@`, o CSV coloca um apóstrofo (`'`) na frente, para o Excel não tratar como fórmula. O arquivo `.txt` não é alterado.

**O ZIP contém:** `001.jpg, 002.jpg…` · `descricoes.txt` (texto) · `descricoes.csv` (abre no Excel). Tudo na ordem em que as fotos foram tiradas (do mais antigo para o mais recente), a não ser que você tenha reordenado.

A etiqueta **"exportada"** só aparece se você realmente baixou ou compartilhou o ZIP **e não mexeu em mais nada depois** (foto nova, descrição, ordem ou foto apagada voltam a mostrar "não exportada"). Cancelar o Compartilhar não conta.

⚠ **Exporte ao terminar cada vistoria.** Se você limpar os dados do Chrome ou desinstalar o app, as fotos guardadas nele são apagadas.

### Como atualizar o app quando eu mandar uma versão nova
Publique os arquivos novos no mesmo endereço (Netlify: arraste a pasta de novo no mesmo site; GitHub: envie os arquivos). No celular, **abra o app duas vezes**: na 1ª ele mostra a versão guardada e baixa a nova em segundo plano; na 2ª já aparece a nova. Não precisa reinstalar nem perde as fotos.

## 3. Testar no computador (opcional)
Dê **duplo clique em `abrir-no-computador.bat`** (Windows; precisa do Python instalado) ou `abrir-no-computador.command` (Mac/Linux). Abre o app no navegador do PC. Serve só para olhar/testar: para usar no celular, siga o item 1.

## 4. Ajustes (premissas editáveis)
Tela **⚙ Ajustes**. Valores iniciais são **sugestões** (marcados em amarelo), não regras de norma:
| Ajuste | Sugerido | Para que serve |
|---|---|---|
| Tamanho máximo da foto | 1920 px | Foto menor = cabe mais fotos no celular e ZIP mais leve |
| Qualidade | 85% | Mais alto = mais nítida e mais pesada |
| Dígitos da numeração | 3 | 001, 002… (passa a 4 se tiver mais de 999 fotos) |
| Incluir .txt / .csv | sim / sim | Quais arquivos de descrição entram no ZIP |

Fontes/normas: este app **não usa fórmulas nem critérios técnicos de norma** (não classifica anomalias). Se no futuro incluirmos classificação (ex.: ABNT NBR 16747), as regras serão conferidas na norma e citadas no app.

---

## 5. O que foi testado e o que NÃO foi

**Testado (automático, passou em 3 rodadas seguidas):**
- **23 testes de código** (`npm test`): ZIP validado pelo `unzip` oficial e pelo Python; CRC32 contra valores conhecidos; ordem e numeração; avisos; CSV seguro; leitura do cabeçalho JPEG (tamanho e orientação, nos dois formatos de bytes, com arquivo estragado ou cortado); cálculo do tamanho final; regra de "exportada"; mensagens de erro; espaço livre; ajustes inválidos.
- **Teste no Chrome simulando celular** (`python3 tests/e2e/fluxo.py`, 27 verificações): fluxo completo; descrição mantida ao voltar/parar de digitar/esconder o app; "exportada" correta; CSV seguro; migração do banco da 0.1; lista leve; troca rápida de telas; pouco espaço (avisa, **nunca bloqueia**), erro de gravação, foto inválida, navegador sem armazenamento; **foto de 48 MP (8000×6000) com orientação EXIF 6 e 8**: o navegador decodifica só 1440×1920 (antes 8000×6000, cerca de 190 MB), e a foto sai em pé e com as cores certas; **compartilhar no estilo do Chrome** (imagem e texto aceitos, ZIP recusado): sai fotos + textos na ordem, no instante do toque, e recusa do Android não marca como exportada; versão nova chegando sozinha; uso sem internet.

**NÃO testado (você precisa conferir no seu celular):**
- **Memória real do seu celular:** simulei a economia de memória (o navegador agora decodifica a foto já reduzida), mas não consigo medir o seu aparelho. Se ainda faltar memória, veja o item 9 dos riscos e me diga a mensagem exata.
- O **Compartilhar** real do seu Android: pelo que pesquisei o Chrome só aceita certos tipos de arquivo e ZIP não está entre eles; não consegui conferir a lista completa do Chromium.
- A **câmera real do Android**. Os testes usaram a câmera falsa do Chrome: confirmam que o app PEDE a lente traseira, abre a câmera uma vez só, desliga ao sair e trata erros. **Não confirmam** qual lente cada modelo entrega nem a qualidade da imagem: isso só o seu celular mostra (veja o teste de campo abaixo).
- **Instalação como app** (menu "Instalar app"), o **ícone** na tela inicial e o funcionamento **offline** no seu aparelho.
- **Espaço livre real**: o aviso de pouco espaço depende de o Chrome informar a cota; no teste ela foi simulada.
- Muitas fotos (200+) e celular com pouca memória.
- Publicação em Netlify/GitHub (passos descritos, não executados por mim).
- iPhone (não foi o pedido).

## 6. Riscos conhecidos
1. **Dados ficam no Chrome do celular.** Limpar dados do navegador/desinstalar apaga tudo → exporte sempre. (O app pede ao Android "armazenamento persistente", mas ele pode negar.)
2. **Celular com pouca memória** pode recarregar o Chrome enquanto a câmera está aberta, e a foto daquele momento pode se perder. Quando a foto chega ao app, ela é salva na hora, antes da descrição.
3. **Sem backup automático.** Não há nuvem nesta versão.
4. **Fotos reduzidas a 1920 px** por padrão. Se precisar de resolução total, aumente em Ajustes (até 4000).
5. **A foto não traz localização (GPS)**: o navegador remove esses dados.
6. Se a foto não puder ser reduzida, o app guarda a original (uma vez só), mostra "sem prévia" e, na exportação, usa a extensão real do arquivo (ex.: `.png`) e avisa.
7. **Exportar muitas fotos de uma vez usa memória do celular.** Em vistorias muito grandes (centenas de fotos), exporte em duas vistorias separadas.
8. O aviso de espaço é uma estimativa do Chrome, não uma garantia. O app **só avisa; nunca impede** de tirar foto. Em *Ajustes → Armazenamento* você vê quanto o app usa.
9. **"Sem memória" pode ser do próprio celular, não do app.** O botão de câmera usa a câmera do Android, que **também salva a foto original (grande) na galeria**. Com o celular quase cheio, a câmera recusa. Confira *Configurações → Armazenamento*, apague o ZIP e as vistorias já exportadas, limpe a galeria e esvazie a lixeira da galeria.

### Câmera: dentro do app × câmera do Android
- **Dentro do app (padrão):** abre sempre a lente traseira e fica aberta entre as fotos. A qualidade do quadro costuma ser um pouco menor que a do app de câmera do Android (sem HDR/processamento extra), mas boa para laudo (até 1920 px).
- **Câmera do Android (Ajustes → Câmera):** mais qualidade, porém o Android decide a lente e pode abrir a frontal (era o problema da versão 0.2.1) e também guarda a foto grande na galeria.
- Na primeira vez o Chrome pede permissão para a câmera: toque em **Permitir**. Se bloquear sem querer: cadeado ao lado do endereço → Permissões → Câmera.
- Se a câmera dentro do app falhar, aparece o botão **Usar a câmera do Android**.

## 7. Vale gerar .exe ou publicar online?
| Opção | Prós | Contras | Veredito |
|---|---|---|---|
| **App instalável (o que entregamos)** | Grátis, sem loja, offline, câmera nativa, atualiza trocando os arquivos | Precisa publicar o programa 1 vez (link público); dados no Chrome | ✅ **Melhor para 1 pessoa** |
| **.exe (Windows)** | Roda no PC | **Não roda no celular**; não ajuda no campo | ❌ Só vale se quiser montar o laudo no PC com o ZIP |
| **.apk (app Android)** | Mais "app de verdade" | Exige ferramentas pesadas, instalar de fonte desconhecida, mais difícil atualizar | ⏳ Só se o app instalável não atender |
| **Online com login/nuvem** | Backup automático, vários aparelhos | Custo, privacidade das fotos dos clientes, mais complexo | ⏳ Etapa futura |

## 8. Próximas etapas sugeridas
1. **Você testar 1 vistoria real** e me contar o que atrapalhou.
2. Exportar em **Word (.docx)** com foto + legenda numerada.
3. Campos extras: local/ambiente, tipo de anomalia (ligado ao seu fluxo de laudo), GPS.
4. Backup automático (Drive).

## Organização do código (para quem for mexer)
- `js/storage.js` – onde os dados ficam (trocável por outra fonte; fotos cheias em tabela separada)
- `js/exporter.js` – regras de nome/ordem/textos (sem tela, testável)
- `js/zip.js` – gera o ZIP · `js/images.js` – reduz fotos · `js/config.js` – premissas · `js/mensagens.js` – textos de erro e aviso de espaço · `js/camera.js` – abre a câmera traseira (sem tela, testável)
- `js/app.js` – telas · `sw.js` – offline · `tests/` – testes

## Histórico
- **0.2.2** – Câmera dentro do app, sempre traseira (a câmera do Android reabria na frontal), aberta uma vez para várias fotos, desligada ao sair/esconder o app; opção em Ajustes e reserva para a câmera do Android.
- **0.2.1** – Correções do primeiro teste em campo: falta de memória após ~10 fotos (a foto agora é decodificada já reduzida, e o app nunca mais bloqueia a câmera por estimativa de espaço; Ajustes mostra o armazenamento); Exportar: compartilhar fotos e textos soltos (o Chrome não compartilha ZIP), pronto antes do toque, com mensagens em português.
- **0.2** – Correções do code review: descrição grava sozinha; "exportada" só quando realmente exportou e sem alterações depois; lista de vistorias leve (fotos cheias em tabela separada, com migração automática da 0.1); CSV protegido contra fórmulas do Excel; atualização automática do app; proteção contra tela antiga por cima; aviso de pouco espaço e erros claros; fotos que não são JPEG; ícone adaptável do Android; testes ampliados.
- **0.1** – Versão mínima.
