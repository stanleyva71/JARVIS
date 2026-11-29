# Fala do Leon

O visualizador usa `leon_lipsync.glb`. Em **Rosto → Articulação da fala**, toque em qualquer uma das 14 poses ou mova **Abertura da mandíbula**. **Neutral** recupera o repouso. Para ouvir um exemplo, carregue `validacao/bom-dia.wav`, escreva **Bom dia** em **Texto pronunciado** e clique em **Reproduzir**. O visema ativo e a barra de progresso acompanham a reprodução. **Parar** interrompe áudio e articulação. Desmarcar **Sincronizar a boca** mantém o áudio em andamento.

[Grade refinada](validacao/fala.png) · [Grade anterior](validacao/fala-antes.png) · [Medições atuais](validacao/fala.json) · [Medições anteriores](validacao/fala-antes.json)

## Diagnóstico do rig

A cópia animada de origem usa uma skin com 662 juntas. A inspeção dos atributos de cada primitiva encontrou zero morph targets. A malha `24_head` possui 11.266 vértices e inclui as superfícies dos lábios. O lábio superior tem controles centrais e três seções laterais de cada lado. O inferior tem a mesma divisão e acompanha a mandíbula. Os controles primários “a” conduzem os filhos “b”. Os cantos internos da boca e os controles mais externos, junto às bochechas, têm pesos próprios.

O osso `head jaw_0263` gira sob a cabeça. A malha interna `24_mouth` tem 2.971 vértices e reúne arcadas e língua. Os dentes superiores acompanham a cabeça e os inferiores acompanham a mandíbula. Cinco ossos da língua, de `head tongue a_0287` a `head tongue e_0291`, são filhos da mandíbula e controlam regiões sucessivas da base à ponta. As poses de fala foram criadas sobre esses controles esqueléticos. As malhas, os pesos da pele, as texturas e os materiais vêm da versão aprovada do personagem.

## Articulação e refinamento

| Visema | Movimento |
| --- | --- |
| Neutral / MBP | Repouso original / fechamento dos lábios para m, b e p, com leve compressão. |
| AA / E / I | Abertura principalmente vertical no A, moderada no E e pequena no I. |
| O / U | Aproximação dos cantos e projeção central. O tem maior abertura e U maior projeção. |
| FV | O lábio inferior recua e aproxima-se dos incisivos superiores. A distância mediana medida da borda dos incisivos à superfície labial foi de 0,72 mm. |
| L / TD / KG | Elevação anterior da língua para L e T/D/N. Em K/G a elevação se concentra mais atrás. |
| R / CH / SZ | Movimento curto de mandíbula para R, projeção leve para CH/J e pequena passagem de ar para S/Z. |

A calibração limita o deslocamento lateral por pose e concentra parte da abertura no centro dos lábios. A animação usa os cantos labiais internos. Os controles externos das bochechas ficam em repouso. A medida de largura usa os mesmos grupos de 12 vértices em cada comissura antes e depois de cada pose. A distância horizontal em repouso foi de 47,72 mm. O alargamento de E passou de 4,10 para 0,35 mm. I passou de 6,44 mm de expansão a 0,39 mm de contração. L e TD mantiveram a largura de repouso. As duas grades usam a mesma câmera, luz, distância e expressão de base, com movimentos de comportamento suspensos durante as imagens.

As 14 poses estão no GLB como clipes estáticos `Speech_*`. O clipe adicional `Speech_Jaw` controla a abertura manual entre 0 e 9 graus. Na fala, cada pose já contém sua parcela de mandíbula. O controlador interpola os pesos de poses adjacentes em uma janela de 70 ms, com 40 ms de antecipação e 30 ms de saída. O perfil de cosseno suaviza o início e a saída de cada contribuição. O sinal de áudio modula discretamente a força das vogais.

## Integrar áudio já produzido

Copie o GLB e a pasta `visualizador/src/speech/`. O módulo usa Three.js e Web Audio no navegador. A futura ponte do JARVIS poderá encaminhar o resultado da seleção existente `fish_audio_leon`, identificada pelo usuário como a voz de Felipe Grinnan. A seleção e a referência permanecem sob responsabilidade do assistente. O laboratório recebe a fala já gerada. A mesma chamada serve para resultados de Fish Audio, Piper, ElevenLabs ou de um arquivo gravado.

```js
import { LeonSpeech } from './speech/player.js';

const speech = new LeonSpeech(leon.scene, leon.animations);

// pcm é o próprio bloco de áudio produzido para os alto-falantes.
// taxa e canais vêm dos metadados do áudio. Os tempos opcionais são em segundos.
async function reproduzirResposta({ id, pcm, taxa, canais, textoPronunciado, visemas }) {
  return speech.playSpeech({
    sessionId: id, audio: pcm, format: 's16le', sampleRate: taxa, channels: canais,
    transcript: textoPronunciado, visemes: visemas,
  });
}

function atualizar(dt, camera) {
  comportamento.update(dt, camera);
  speech.update();
  renderer.render(scene, camera);
}

function interromper(id) { speech.stop(id); }
```

- **PCM** pode ser um `Int16Array` ou `Float32Array` normalizado, com canais intercalados e taxa informada. Para bytes PCM de 16 bits little-endian, use `format: 's16le'`. **WAV** pode ser um `File`, `Blob` ou `ArrayBuffer` contendo o cabeçalho. Nesse caso, omita `format` e o decodificador lerá a taxa e os canais. Também é aceito um `AudioBuffer` já decodificado.
- **Sessão** identifica a resposta. Uma nova chamada substitui a anterior. `stop(id)` interrompe a sessão correspondente, inclusive durante a preparação. O término natural e a interrupção devolvem a boca ao repouso. O navegador pode exigir um clique inicial para habilitar a saída sonora.
- **Relógio** é o do mesmo `AudioContext` que toca o único buffer de áudio da resposta. Nessa modalidade, entregue a reprodução ao laboratório. Quando o JARVIS já estiver reproduzindo o áudio, use o modo de controle facial abaixo para manter a saída de áudio existente.
- **Transcrição** é o texto efetivamente pronunciado pelo sintetizador. Envie por extenso números, datas e abreviações como foram lidos. O modo atual prepara uma fala completa. Um adaptador que recebe fragmentos PCM deve reunir os fragmentos da mesma sessão, em ordem e com o mesmo formato.

### Tempos de visemas ou fonemas

Os tempos externos têm prioridade. Use intervalos ordenados, sem sobreposição, com início inclusivo e fim em segundos desde o início do áudio. Os espaços entre intervalos tendem à pose neutra. O exemplo ilustra o formato do JSON aceito no visualizador.

```json
{"visemes":[{"start":0.10,"end":0.18,"value":"MBP"},{"start":0.18,"end":0.34,"value":"O"}]}
```

Também é possível passar `phonemes: [{start, end, value}]` com fonemas IPA reconhecidos, por exemplo `ɐ̃`, `ɾ`, `tʃ` ou `ʒ`. Envie apenas uma das duas listas. A tabela de símbolos aceitos e o mapeamento para os controles estão em [alignment.js](visualizador/src/speech/alignment.js).

Quando o provedor entrega apenas áudio e texto, o laboratório estima os visemas localmente. As regras de português brasileiro tratam, entre outros casos, dígrafos, vogais nasais, redução de E/O finais e palatalização de T/D. A análise de áudio usa quadros de 10 ms para localizar pausas, mudanças de energia e transições para ruído de fricção. Os limites são aproximados, especialmente em falas longas, grafias ambíguas e pronúncias regionais. Para obter marcações mais precisas, um adaptador pode converter a trilha de fonemas de um alinhador local em intervalos IPA. O Montreal Forced Aligner é uma opção para alinhar transcrição e áudio com um dicionário e modelo acústico compatíveis. [Documentação do alinhador](https://montreal-forced-aligner.readthedocs.io/en/latest/user_guide/workflows/alignment.html)

### Quando o reprodutor do assistente for dono do áudio

```js
import { SpeechFace } from './speech/face.js';
import { estimateTimeline, readTimeline, sampleTimeline } from './speech/alignment.js';

const face = new SpeechFace(leon.scene, leon.animations);
const cues = visemes != null
  ? readTimeline(visemes, audioBuffer.duration)
  : estimateTimeline(audioBuffer, textoPronunciado);

// A cada quadro, depois de atualizar o comportamento e antes de renderizar:
function atualizarBoca(segundosReproduzidos) {
  face.blend(sampleTimeline(cues, segundosReproduzidos));
}
// Ao parar, pausar ou encerrar o transporte:
function repouso() { face.neutral(); }
```

Use a posição real do dispositivo/reprodutor para `segundosReproduzidos`. Para ajustes manuais, use `face.pose('FV', 0.6)` ou `face.blend({ MBP: 0.4, AA: 0.6 })`. Pesos de 0 a 1 controlam a intensidade. A soma acima de 1 é normalizada. Cada região tem um único controlador ativo de fala por personagem.

## Reprodução dos testes

Na pasta `saida/`, execute `python3 scripts/exportar_fala.py` para gerar o GLB a partir de `leon_animated.glb`. A exportação usa Python e NumPy. O script acrescenta clipes e seus canais ao final da cópia animada. O bloco binário preexistente de 307.479.428 bytes foi conferido byte a byte.

Após instalar as dependências do visualizador, rode `python3 scripts/testar_browser.py --fala` com Playwright e Chromium. O teste importa o GLB em uma página independente, renderiza cada pose, mede a superfície dos lábios e as arcadas, reproduz um WAV real, verifica o retorno ao repouso e a interrupção e mede a atuação simultânea de olho, pálpebra e cabeça. Os resultados e a grade saem em `validacao/fala.json` e `validacao/fala.png`.

A gravação de teste é “Bom dia”, de André Koehne, publicada sob CC0 e convertida para WAV PCM de 16 bits. Para avaliar o timbre e o ritmo de Felipe Grinnan na configuração específica do usuário, carregue um WAV já produzido com `fish_audio_leon` e informe o texto correspondente. [Gravação e crédito no Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Pt-br_(Koehne)-bom_dia.mp3)
