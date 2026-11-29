# Leon Animation Lab

O visualizador abre **leon_lipsync.glb**, com 14 visemas, controle da mandíbula e reprodução sincronizada de áudio em português. Para testar a fala, selecione **Rosto** e use **Articulação da fala**. [Guia da fala e integração com a voz do JARVIS](FALA.md) · [Grade atual dos visemas](validacao/fala.png) · [Grade anterior](validacao/fala-antes.png)

`leon_animated.glb` contém o personagem completo e os clipes esqueléticos **Blink** e **IdleHead**, em glTF 2.0. O GLB inclui as texturas e pode ser usado sozinho para reproduzir esses dois clipes. O olhar e a postura dinâmica usam os módulos JavaScript descritos abaixo. O laboratório roda em um projeto independente do JARVIS.

[Contato visual e direções do olhar](validacao/olhar.png) · [Quadros da piscada renderizados após a reimportação](validacao/piscada.png) · [Inventário do modelo](validacao/inventario.json) · [Medições do teste WebGL](validacao/resultado.json)

## Abrir o visualizador

Na raiz de JARVIS, com Node.js 22.12+ ou 20.19.x e um navegador com WebGL 2, execute os comandos abaixo. O terminal informa o endereço local.

```bash
cd LeonAnimationLab/saida/visualizador
npm ci
npm run dev
```

Use **Busto** para observar a postura e **Rosto** para avaliar os olhos. Arraste para girar a câmera, use **+** e **−** ou faça o gesto de pinça. Todos os movimentos começam ligados, exceto quando o navegador indica preferência por movimento reduzido.

- Para isolar os olhos, desligue **Movimento da cabeça** e alterne **Esquerda** e **Direita**. Os lados correspondem ao ponto de vista do Leon.
- Para conferir contato visual, pressione **Câmera** e gire discretamente a vista durante os quatro segundos do comando. Desligar **Contato visual automático** mantém os comandos manuais disponíveis.
- Para isolar a cabeça, desligue **Movimento dos olhos**. Os controles de intensidade vão de 0% a 150%. A intensidade ocular ajusta a amplitude das explorações e das pequenas correções. A câmera continua sendo um alvo preciso enquanto o movimento ocular está ativo.
- **Piscar agora** funciona em qualquer direção, inclusive com as piscadas automáticas desligadas.

O arquivo tem cerca de 293 MiB, incluindo 21 imagens de 4096 × 4096. No primeiro carregamento, a preparação das texturas pode levar alguns instantes. Para gerar uma versão estática com o modelo incluído, rode `npm run build`. Use `npm run preview` para abri-la localmente ou sirva a pasta `dist/` por HTTP.

## Diagnóstico do modelo recebido

| Componente | Estrutura encontrada |
| --- | --- |
| Cena | 765 nós. A cadeia principal passa por `Sketchfab_model`, o nó FBX, `RootNode`, `Armature` e `Object_4`. Este último contém o esqueleto e os nós das malhas. |
| Geometria | 49 malhas, 247.572 triângulos, uma skin com 662 juntas e matrizes inversas de ligação. |
| Superfícies | 48 materiais, 58 texturas PNG incorporadas e um sampler. Os materiais usam dados PBR, mapas normais e a extensão original `KHR_materials_specular`. O material `5_brows-eyelashes` recebe um fator marrom escuro para que a máscara branca de fios da textura apareça como sobrancelhas e cílios castanho-escuros. |
| Pálpebras | A superfície palpebral faz parte da malha `24_head`. Há quatro segmentos superiores e quatro inferiores por olho. Os pivôs “a” ficam junto ao centro do globo e seus filhos “b” conduzem a pele. Os cantos e as dobras têm controles próprios. |
| Olhos e cílios | As malhas `24_eyes` e `27_eyes.env` abrangem os globos e a camada ocular externa. A malha `5_brows-eyelashes` compartilha pesos palpebrais nos cílios. `7_eyewet` e `7_eyeshadows` completam o contorno. |
| Cabeça e pescoço | `head neck lower_096` → `head neck upper_097` → `head_098`. |
| Boca | A malha `24_mouth`, a mandíbula e os controles de lábios e língua são utilizados pela versão de fala descrita em [FALA.md](FALA.md). |
| Animação de origem | Zero clipes e zero morph targets. Os pesos originais permitem mover as pálpebras superiores e inferiores independentemente e obter fechamento completo. |

O inventário identifica individualmente as malhas, seus materiais, todos os nós e pais, as juntas, os parâmetros dos materiais e os índices, formatos e dimensões de cada textura. Os prefixos de malha na tabela abreviam os nomes originais.

## Animações e geração

**Blink** dura 296 ms. As duas pálpebras superiores descem sobre os globos em 92 ms, as inferiores sobem discretamente e a pose permanece fechada por 33 ms. A reabertura leva 171 ms. São 16 canais de rotação, calibrados para cada órbita. O exportador ajusta os pesos dos cílios superiores direitos à superfície da pálpebra sob a raiz de cada fio. Os ângulos e a curva temporal estão em `scripts/exportar.py`.

**IdleHead** dura 12 segundos, com pequenas rotações distribuídas entre os dois ossos do pescoço e a cabeça. A curva periódica tem posições coincidentes nas pontas do clipe. Seus três canais podem ser reproduzidos junto com qualquer fase de **Blink**.

O exportador acrescenta as trilhas diretamente ao GLB de cópia. Mantém o bloco binário de origem e acrescenta os dados de animação ao final. A cópia animada inclui os pesos corrigidos dos cílios superiores direitos e a cor castanha do material de cílios e sobrancelhas. O processo usa Python e NumPy e dispensa Blender.

Para regenerar e conferir os arquivos, execute a partir desta pasta `saida/`, com Python 3.11+ e NumPy instalado.

```bash
python3 scripts/exportar.py
python3 scripts/inspecionar.py
```

O exportador lê `leon_original.glb`, confere a assinatura SHA-256 e grava `leon_animated.glb`. A cópia preservada e o arquivo recebido têm SHA-256 `0c979151648950627cb4179c01085cf1de9de0f7d8cc7d3e1d63d4ac337be0a8`. A comparação verificou os 307.184.080 bytes de geometria, rig, texturas e demais dados do bloco binário original.

## Reutilizar o comportamento em outro projeto Three.js

Copie o GLB e, de `visualizador/src/`, copie `behavior.js`, `motion.js` e a pasta `behavior/`, mantendo os caminhos relativos. Os módulos dependem apenas de Three.js. O exemplo pressupõe uma cena, uma câmera e um renderer já criados.

```js
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LeonBehavior } from './behavior.js';

const leon = await new GLTFLoader().loadAsync('./leon_animated.glb');
scene.add(leon.scene);
const comportamento = new LeonBehavior(leon.scene, leon.animations);

let anterior;
renderer.setAnimationLoop(agora => {
  const dt = anterior === undefined ? 0 : Math.min((agora - anterior) / 1000, 0.1);
  anterior = agora;
  // Se houver controles de órbita, atualize a câmera antes desta chamada.
  comportamento.update(dt, camera);
  renderer.render(scene, camera);
});

// Exemplos de comandos do assistente
function atenderUsuario() { comportamento.lookAt('camera', 3); }
function olharParaEsquerda() { comportamento.lookAt('left', 2); }
function piscar() { comportamento.blinkOnce(); }
```

| API | Uso |
| --- | --- |
| `lookAt('camera' \| 'left' \| 'right', segundos)` | Assume o alvo pelo tempo indicado e retoma o repouso automaticamente. O padrão é 4 segundos. Use `Infinity` para manter o comando até `releaseGaze()`. |
| `setEyes`, `setHead`, `setContact`, `setAutomatic` | Recebem um booleano e controlam olhos, cabeça, contato automático e piscadas automáticas, respectivamente. |
| `setEyeIntensity`, `setHeadIntensity` | Recebem um multiplicador entre 0 e 1,5. O valor inicial é 1. Zero devolve a região ao repouso. |
| `update(dt, camera)` | Recebe segundos e a câmera Three.js ativa. O controlador avança seu mixer uma vez e usa a posição mundial atual da câmera. |

**Direção do olhar.** O osso `head eyeball left_0120` é pai da íris esquerda, e `head eyeball right_0108` é pai da direita. O controlador calibra cada eixo óptico pelo vetor do centro do globo até a íris filha e gira cada globo em seu próprio pivô. Ambos visam o mesmo ponto, com a convergência que a distância pede. Quando a câmera chega muito perto, a distância de fixação tem um mínimo de 4,7 distâncias interoculares (cerca de 29 cm neste modelo). Uma câmera muito lateral satura o alcance do olhar. Se passar para trás do tronco, o personagem volta a mirar para a frente.

**Ritmo.** `behavior/attention.js` alterna observações de 1,25 a 3,9 segundos, breves sacadas e pequenas correções durante a fixação. Os contatos automáticos duram entre 2,2 e 4,4 segundos. `behavior/head.js` distribui ajustes de postura e intercala pausas. Depois de uma espera de 5 a 12 segundos, o rosto pode virar de 2,4° a 3,6° para um lado, com uma breve pausa e retorno suave. A intensidade da cabeça também regula esse gesto. Quando a cabeça acompanha uma mudança, espera entre 160 e 340 ms e segue apenas parte do ângulo dos olhos.

**Composição.** `motion.js` continua tocando Blink e IdleHead. A cada quadro, `behavior.js` restaura a pose anterior ao ajuste procedural, avança o mixer, guarda a nova pose e aplica os ajustes de pescoço, cabeça e globos por meio de `behavior/rig.js`. Isso preserva a autoria da piscada nos 16 ossos palpebrais e impede o acúmulo de rotações. A aplicação pode usar o mixer em `comportamento.motion.mixer` para suas próprias ações e manter `comportamento.update` como único ponto de avanço do tempo.

## Reproduzir apenas os clipes do GLB

Exemplo para uma aplicação que já possui `scene`, `renderer` e `camera`. Coloque o GLB no caminho servido pela aplicação. O carregador retorna os clipes e o mixer aplica as trilhas aos ossos do modelo. [GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html) · [AnimationMixer](https://threejs.org/docs/pages/AnimationMixer.html)

```js
import { AnimationClip, AnimationMixer, LoopOnce } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const model = await new GLTFLoader().loadAsync('./leon_animated.glb');
scene.add(model.scene);
const mixer = new AnimationMixer(model.scene);
const action = name => mixer.clipAction(AnimationClip.findByName(model.animations, name));
const blink = action('Blink').setLoop(LoopOnce, 1);
const idle = action('IdleHead');
idle.play();

function piscar() {
  if (!blink.isRunning()) blink.reset().play();
}
// Vincule piscar ao botão da aplicação. Use idle.stop() e idle.play() para o repouso.
let previous;
renderer.setAnimationLoop(now => {
  const dt = previous === undefined ? 0 : (now - previous) / 1000;
  previous = now;
  mixer.update(dt);
  renderer.render(scene, camera);
});
```

O GLB armazena o fechamento, a pausa, a reabertura e todo o ciclo da cabeça. O código da aplicação decide **quando** iniciar cada ação. Para reutilizar o agendamento do laboratório, copie [motion.js](visualizador/src/motion.js). Instancie `new LeonMotion(model.scene, model.animations)` e chame `update(deltaEmSegundos)` a cada quadro. O controlador disponibiliza `blinkOnce()`, `setAutomatic(boolean)` e `setIdle(boolean)`, sorteia intervalos entre 2,4 e 6,8 segundos e suaviza a entrada e a saída do repouso.

## Validação independente

A página em `validacao/` importa Three.js diretamente por um mapa de módulos e carrega o GLB exportado por HTTP. Ela cria seu próprio mixer, cena, iluminação e câmera. O teste da cobertura usa um passe de profundidade em WebGL com a pele, os globos e a superfície ocular externa. Cabelo, cílios e linha úmida são excluídos desse passe. A sequência fotográfica usa os materiais do arquivo.

| Medida no GLB reimportado | Resultado |
| --- | --- |
| Globos visíveis de frente | 10.882 e 11.377 pixels na pose inicial. Zero em ambos a 92 e 125 ms. Na reabertura, as duas contagens voltam ao valor inicial. |
| Vistas oblíquas | Zero pixels oculares na pose fechada nas sete vistas, incluindo vistas a ±35° na horizontal e ±20° na vertical. |
| Região deformada por Blink | Deslocamento máximo de 8,98 mm na pele e 12,59 mm na malha de cílios e sobrancelhas. Zero na pele facial fora dos pesos palpebrais, nos globos, na boca e na jaqueta. |
| Repouso | Em 720 passos a 60 Hz, a cabeça chegou a 1,32° de rotação e 1,05°/s. Voltou à pose inicial no fim do loop. Tocar Blink simultaneamente preservou a rotação de IdleHead. |

Para abrir o teste depois de instalar as dependências do visualizador, execute em `saida/` e acesse `http://127.0.0.1:8000/validacao/`.

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Para repetir o teste automatizado e atualizar o PNG e o JSON, instale o pacote Python `playwright` e o Chromium correspondente com `python3 -m playwright install chromium`. Depois execute `python3 scripts/testar_browser.py`. O script usa uma porta local temporária e encerra o navegador e o servidor ao terminar.

## Validação do comportamento

Execute `python3 scripts/testar_browser.py --comportamento` em `saida/` ou abra `/validacao/?comportamento` no servidor de teste. Esta página usa o GLB, o controlador reutilizável e uma câmera própria. Ela mede a direção das pupilas usando os vértices no centro da textura de cada olho.

Em close, o erro angular de cada pupila ao mirar a câmera ficou abaixo de 0,01° nas duas posições testadas. Os comandos laterais produziram uma excursão de aproximadamente 30° entre os extremos. Nos primeiros 100 ms de uma troca de lado, os olhos giraram cerca de 29° e a cabeça girou 0,06°. Com a cabeça já acompanhando, a piscada cobriu todos os pixels dos globos no quadro fechado. Em 60 segundos de tempo simulado com semente fixa, ocorreram seis contatos espontâneos, entre 2,75 e 4,35 segundos. Com o olhar fixo na câmera, o centro do queixo percorreu 10,4 mm entre as duas poses laterais de repouso. [Quadros renderizados](validacao/olhar.png) · [Medições](validacao/comportamento.json)

## Crédito do modelo

O GLB recebido credita **zHairezt** pelo modelo *Leon S.Keneddy R4R (With Bones)* e informa a licença CC BY 4.0. As versões do laboratório acrescentam Blink, IdleHead e, na edição de fala, os controles de articulação. [Modelo de origem](https://sketchfab.com/3d-models/leon-skeneddy-r4r-with-bones-d3d198784a7a4e0fbc789dc7778b9db1) · [Licença indicada no arquivo](https://creativecommons.org/licenses/by/4.0/)
