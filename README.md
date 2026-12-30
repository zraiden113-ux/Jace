# JACE

Corrida antigravidade para 1 a 6 pessoas no canal de voz do Veyvox, com vagas opcionais para CPU. Ao iniciar sozinho, você corre contra cinco bots. No Windows, abra Jogar.cmd, informe um apelido, crie uma sala e clique em Correr contra 5 bots. A direção usa W para acelerar, A e D para virar e S para frear. Passe pelas setas azuis para ativar a turbina. São três voltas e há 35 segundos para terminar depois do vencedor, com limite total de quatro minutos.

## Garagem e física

Nesta versão, todos os modelos possuem malhas com silhuetas, faróis, lanternas, grades, portas, vidros, retrovisores e turbinas próprios. Os 39 ângulos são pré-renderizados e carregados integralmente antes de abrir o menu. A garagem oferece vista frontal e traseira; a pintura muda sem refazer a geometria. O jogo desenha as imagens finais no Canvas durante a corrida. Use node render-cars.mjs para regenerar os recursos e node sprite-test.mjs para verificá-los.

Para jogar imediatamente contra bots sem instalar Node, abra o arquivo JACE-JOGAR-V2.html na raiz do ZIP. A versão offline não conecta ao Veyvox.

13 carros fictícios com carrocerias próprias (SUVs, sedãs, compactos e esportivo). Todos possuem quatro propulsores e pintura personalizável. Pistas com 26 unidades de largura (antes 20). A física resolve contatos entre carros, com deslocamento, alteração de velocidade e faíscas. Motores e colisões usam áudio sintetizado em tempo real, que varia de acordo com a velocidade, aceleração e proximidade dos adversários. O botão Som controla a trilha e os efeitos.

## Itens e minimapa

Durante a corrida, o minimapa mostra a posição de cada piloto ao longo da volta. Passe pelas caixas luminosas para receber impulso, míssil ou mina. Pressione **X** ou toque no botão do item para usá-lo. Os mísseis buscam um rival atrás, e as minas ficam na pista por alguns segundos. As caixas reaparecem após sete segundos. Os bots também coletam e usam itens.

As pistas são pré-calculadas para as três voltas. A projeção usa amostras armazenadas e suaviza a distância até o horizonte. Os carros têm novas entradas de ar, detalhes nas soleiras e difusores. A garagem oferece 24 pinturas prontas, incluindo vermelho.

## Áudio e desempenho

O botão **Áudio** abre os controles de volume geral, música e efeitos. As preferências são salvas no navegador pelo VeyVox. A garagem inclui 14 cores prontas e mantém a opção de cor personalizada. A faixa original **Arrancada de Aço**, um rock instrumental de corrida, toca no menu e na garagem. Cada circuito mantém sua própria música durante a corrida.

O desenho reduz os detalhes distantes e ajusta a resolução gradualmente quando o dispositivo demora a renderizar. A síntese dos motores é atualizada a 20 Hz, e as chamadas ao servidor continuam agrupadas e espaçadas.

## Operação

O líder cria uma sala no seletor do Veyvox e escolhe o circuito. Cada jogador escolhe sua carroceria e pintura. O botão de bots completa o grid. Uma nova pessoa pode ocupar a vaga de um bot antes da largada. Alterar a pista limpa as confirmações. Os convidados confirmam e o líder inicia a corrida. Quem sai durante a corrida passa o controle para a CPU. O líder pode solicitar revanche após a classificação.

## Trilha sonora

As três composições instrumentais originais já estão incluídas e são selecionadas automaticamente pelo circuito. Todas têm 60 segundos e retornam ao começo durante a corrida.

| Circuito | Faixa | Estilo |
|---|---|---|
| Órbita Zero | Horizonte de Íons | Trance e eletrônica energética, 144 BPM |
| Neon 88 | Aço e Neon | Metal industrial e sintetizadores, 160 BPM |
| Baía Solar | Marés de Silício | Eletrônica atmosférica com breakbeat, 128 BPM |

Para reproduzir o processo de composição e renderização, rode node compose.mjs. O script cria music0.wav, music1.wav, music2.wav e menu.wav em web. Use node compose.mjs --menu para gerar apenas a faixa do menu. O jogo já vem com os quatro WAVs renderizados. Adicionar_musicas.cmd permite trocar as faixas dos circuitos, se você tiver outros WAVs compatíveis. Reinicie o jogo após uma troca.

## Preparação

Use Node 22 ou mais recente e Python 3.11+. Não há pacotes npm ou pip para instalar. Rode os comandos dentro de Jace.

- node test.mjs testa as três corridas, bots, acesso à sala e coordenadas do desenho.
- node music-test.mjs verifica os quatro WAVs, o acesso HTTP local, a correspondência das pistas e a reprodução solicitada.
- node audio-test.mjs verifica a síntese, a aceleração, a colisão e o silêncio.
- node bridge-test.mjs simula duas interfaces conectadas à API v1 do plugin. O teste usa um contexto Canvas simulado e verifica o pedido da música, sem reproduzir áudio.
- python build.py PASTA_DOS_WAV verifica os três WAVs (60 s, PCM estéreo 16 bits) instalados em web. A pasta opcional pode conter os arquivos anteriores do Sound caso você queira substituí-los.
- node local.mjs oferece uma prévia em http://127.0.0.1:8787 para uma ou mais abas. O parâmetro --lan habilita a rede local. Use apenas em uma rede confiável, pois essa prévia não autentica os nomes. Encerre com Ctrl+C.

## Distribuição Veyvox

Para publicar automaticamente, envie uma tag no formato `vMAJOR.MINOR.PATCH`, como `v0.2.0`. O workflow Release VeyVox executa os testes, publica o pacote e o manifesto na release e atualiza o manifesto na branch `main`.

A versão 0.2.0 foi solicitada como reinício da numeração. Ela é anterior a 0.10.4 pela ordem SemVer. O VeyVox pode exigir a remoção da instalação anterior para instalar esta versão.

Instale no VeyVox pelo [manifesto RAW](https://raw.githubusercontent.com/zraiden113-ux/Jace/main/manifest.json). O endereço permanece igual nas próximas versões.

O processo manual também está disponível.

1. Defina o endereço HTTPS definitivo do arquivo jace-plugin-0.2.0.tar.gz.
2. Rode python build.py web URL_HTTPS_DO_ARQUIVO com os WAVs já incorporados. O script testa o servidor e o cliente e verifica conteúdo, tamanho e hash do pacote.
3. Hospede os dois arquivos gerados em dist. O endereço do tar.gz deve coincidir com o que foi passado ao script. O manifesto é específico para esse arquivo.
4. O administrador da instância instala pela URL HTTPS do manifest.json em Configurações da instância > Jogos. Permissões solicitadas são presença no canal de voz e leitura de perfis. Não há XP externo.
5. Habilite no espaço e teste com duas contas no mesmo canal de voz. Verifique música, confirmação, direção, resultados e retorno ao lobby antes de disponibilizar para mais pessoas.

A integração usa o contrato de createGamePlugin e a ponte postMessage do Veyvox, consultados no Jolf e na documentação de games-platform do Veyvox. O servidor usa relógio de simulação com passos de até 1/60 s e sincroniza por comandos. O cliente desenha os carros pré-renderizados e a pista em perspectiva em Canvas 2D. A latência real depende da instância.

O manifesto declara a licença como `UNLICENSED` enquanto o projeto não tiver uma licença escolhida. As imagens dos carros são incorporadas ao arquivo de dados para evitar dezenas de consultas separadas. Os controles de toque ficam disponíveis em telas sensíveis ao toque. A ponte também informa as teclas ao VeyVox quando a versão da plataforma oferece esse recurso.

Durante a corrida, o cliente agrupa as mudanças de controle e faz no máximo uma chamada a cada 1,1 segundo. A física local prevê o movimento e as colisões entre respostas. Após uma resposta 429, o cliente aguarda e reduz a frequência. Na garagem, as atualizações usam os avisos do VeyVox e uma consulta periódica a cada 15 segundos. Rode `node traffic-test.mjs` para simular seis jogadores e uma resposta 429. Após alterar a física em `server.mjs`, rode `node sync-physics.mjs` para atualizar a cópia usada pelo cliente.

Referências de integração [documentação do VeyVox](https://github.com/bernardokcosta/veyvox/blob/master/docs/systems/games-platform.md) e [Jolf](https://github.com/bernardokcosta/Jolf).
