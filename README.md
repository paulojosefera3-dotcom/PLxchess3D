# PLxchess3D — Arena dos Reinos

Jogo de xadrez 3D para navegador, com tabuleiro interativo, combates procedurais em estilo anime medieval e interface em português. O motor em `src/chess/` é TypeScript puro e não depende de React nem de Three.js.

## Requisitos

- Node.js 20.19+ ou 22.12+ e npm.
- Navegador moderno com WebGL.

## Instalação e execução

Este repositório já contém o template React + TypeScript do Vite. Para criar a base em um diretório realmente vazio, use:

```sh
npm create vite@latest . -- --template react-ts
```

Instale as dependências do jogo e do runner de testes:

```sh
npm install three @types/three @react-three/fiber@latest @react-three/drei@latest zustand
npm install ws
npm install -D vitest tsx concurrently @types/ws @types/node
```

O `package.json` inclui também as dependências de desenvolvimento do Vite, React e TypeScript. Não deve ser necessário `--legacy-peer-deps` nas versões atuais de React e React Three Fiber.

```sh
npm run dev       # inicia Vite (porta 5173) e WebSocket multiplayer (porta 8787)
npm test          # executa os testes do motor com Vitest
npm run build     # verifica os tipos com tsc e cria dist/
```

`npm run dev:client` inicia somente o Vite e `npm run server` inicia somente o servidor online. O script `dev` aceita conexões na rede local para testar em celular; abra no dispositivo o endereço de rede mostrado pelo Vite. Em desenvolvimento, o cliente usa `ws://<host>:8787`; em produção, usa automaticamente `wss://` no mesmo domínio que serve a interface.

## Publicação pública

- O arquivo `render.yaml` prepara um único serviço Node no Render. Ele compila o app e serve a interface, a API de saúde e as partidas WebSocket pelo mesmo domínio, sem marca d’água na interface. O WebSocket verifica `Origin`, limita o payload e restringe conexões concorrentes.
- O GitHub Actions roda `npm test` e `npm run build` em cada push para `main` e pull request antes de uma atualização ser considerada pronta.
- Publique o código em um repositório **público** do GitHub e conecte-o no Render em **New → Blueprint**. O Render lê `render.yaml`, compila o site e fornece o endereço público `onrender.com` ao concluir a publicação.
- A configuração usa o plano gratuito para evitar cobranças automáticas. Serviços gratuitos podem suspender após 15 minutos sem atividade e o primeiro acesso após a suspensão pode demorar cerca de um minuto.
- O disco do serviço gratuito é temporário: o arquivo local de contas pode desaparecer em reinício, suspensão ou nova publicação. Para uma demonstração, isso funciona; para manter contas, configure o banco Supabase gratuito seguindo o guia abaixo. O endpoint `/api/health` informa `storage.durable` e `storage.ready`; não divulgue o jogo com contas persistidas apenas no arquivo temporário.
- A pasta `server/data/` é ignorada pelo Git. Não envie dados locais de contas ao repositório público.

### Banco gratuito para contas

O servidor tem um adaptador PostgreSQL via API REST do Supabase e não precisa de um driver adicional. O banco guarda o registro da conta no servidor; a senha continua como hash scrypt com salt e os tokens persistidos são hashes. O arquivo `server/supabase.sql` cria a tabela privada usada pelo jogo.

1. Crie um projeto no plano Free do Supabase e execute `server/supabase.sql` no SQL Editor.
2. No Supabase, copie a URL do projeto e a chave secreta `service_role` (ou a chave secreta equivalente da API).
3. No painel do Render, abra o serviço **plxchess3d-arena → Environment** e cadastre `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`. A chave fica somente no servidor: nunca a coloque no front-end, em variável `VITE_*`, no GitHub ou em uma mensagem.
4. Defina `REQUIRE_DURABLE_ACCOUNT_STORAGE=true` no Render para impedir que o servidor volte silenciosamente ao arquivo temporário se as variáveis forem removidas. Faça um redeploy e confirme `/api/health`: `storage.provider` deve ser `supabase`, `storage.durable` e `storage.ready` devem ser `true`.

O adaptador grava somente as contas alteradas e carrega o banco no início. Uma indisponibilidade do Supabase impede a inicialização quando ele está configurado, em vez de iniciar com uma base vazia. No plano gratuito atual, o Supabase inclui 500 MB de banco e pode pausar projetos com pouca atividade após sete dias; ele é apropriado para beta/hobby, não oferece backups automáticos do plano pago nem garantia de disponibilidade. A base de contas é privada por RLS e o acesso usa somente a chave do servidor. Revise as cotas e mantenha exportação de backup antes de divulgar amplamente.

O arquivo local é gravado atomicamente e com permissão restrita quando o sistema operacional suporta; essa proteção evita corrupção, mas não transforma o disco efêmero do Render em armazenamento durável. O servidor é de processo único: salas e relógios de partidas ficam na memória e são encerrados quando a instância reinicia. Para manter partidas após reinício ou operar várias instâncias, será necessário migrar salas e estado ao vivo para um coordenador compartilhado (por exemplo, Durable Objects/WebSocket rooms) e não basta aumentar o número de instâncias.

## Como jogar

- A tela inicial funciona como hub: **Jogar**, **Entrar**, **Criar conta**, **Problemas**, **Aprender**, **Treinador**, **Estatísticas**, **Amigos**, **Variantes**, **Histórico** e **Configurações** ficam na navegação lateral (na base da tela em celular).
- Clique em uma peça para selecioná-la e clique numa casa marcada, ou arraste a peça diretamente até a casa de destino. A peça acompanha o ponteiro e destaca a casa sob ela; lances ilegais são descartados. No celular, arraste com um dedo para mover a peça.
- Ao capturar, começa um duelo anime medieval específico para cada peça, com antecipação, arma/feitiço, cortes ou impacto, hitstop, reação do defensor, faíscas e finalização. Use **Pular luta** durante a cena ou habilite o salto automático nas configurações.
- Ao promover um peão, escolha Rainha, Torre, Bispo ou Cavalo no modal.
- Escolha 2 jogadores locais ou IA. A IA oferece três níveis de busca alpha-beta com aprofundamento iterativo, tabela de transposições, ordenação de capturas e busca tática. O cálculo acontece em Web Worker para manter a interface e o tabuleiro responsivos; o treinador reutiliza o mesmo motor.
- Escolha Sem tempo, Ultrabullet, Bullet, Blitz, Rápidas, Clássicas ou um relógio personalizado (1–180 minutos e incremento de 0–60 segundos). Exemplos: 1+0, 2+1, 3+2, 5+3, 10+5, 15+10, 30+20 e 90+30. O incremento é aplicado a cada lance; os relógios locais pausam durante a luta.
- A câmera é livre: arraste uma peça para movê-la; arraste uma área vazia para orbitar. Use a roda do mouse ou a pinça para aproximar/afastar e o botão direito para deslocar o enquadramento. No celular, arraste uma peça para mover e use uma área vazia para orbitar; dois dedos controlam zoom/deslocamento. Os limites mantêm a câmera acima do tabuleiro.
- O painel permite oferecer/aceitar empate, reivindicar repetição tripla ou 50 lances, desistir, copiar PGN e importar/exportar FEN.

## Contas e perfis

- Use as páginas separadas **Entrar** e **Criar conta**. O cadastro tem etapas para credenciais e perfil e confirma a senha antes de enviar. Crie uma conta ou entre antes de usar salas e pareamento online. O nome de usuário identifica a conta; apelido, bio e avatar ficam no perfil privado por padrão.
- Escolha um avatar predefinido ou envie uma imagem. O navegador recorta a imagem centralmente e a converte para WebP quadrado de até 320 × 320, com limite de tamanho para sincronizar rapidamente, armazenado em base64 para exibição imediata.
- A cópia local do perfil fica em `localStorage`. O servidor persiste contas, avatares, estatísticas e até 100 partidas em `server/data/players.json` (diretório ignorado pelo Git). Senhas são armazenadas como hashes scrypt com salt e o servidor guarda hashes dos tokens de sessão.
- Por padrão, o adversário recebe apenas o rótulo genérico “Enxadrista” e um avatar padrão. Se você ativar **Mostrar apelido e avatar aos adversários**, somente esses dois itens são compartilhados; usuário, bio, rating e histórico seguem privados. Você pode desligar esse compartilhamento ao editar seu perfil.
- Vitórias, derrotas, empates e rating ELO inicial 1200 são atualizados pelo servidor no encerramento da partida. Seu perfil completo é enviado somente para sua própria sessão autenticada.
- Para mover a base de dados do servidor, defina `CHESSBOUND_DATA_DIR` para um diretório persistente. O serviço deve usar armazenamento durável e HTTPS/WSS ao ser publicado.

## Treinamento e personalização

- Todos os modos de jogo, aulas, problemas, treinador local, temas de tabuleiro, conjuntos de peças, perfil e amizades são gratuitos.
- As aulas e os sete passos do plano de fundamentos ficam salvos neste navegador; problemas podem ser refeitos à vontade.
- As cores disponíveis incluem Roxo real, Floresta, Safira, Nogueira, Carvão, Borgonha e Pedra medieval.
- Em **Configurações → Aparência da arena**, escolha peças clássicas esculpidas, o conjunto Napoleônico com cavalo de bicórnio e pluma, ou Reinos medievais. O conjunto escolhido também aparece nas cenas de combate.
## Partidas online e cross-play

- **Desafiar amigos:** na página **Amigos**, pressione **Desafiar**, escolha o relógio e sua cor e só então envie o convite. O adversário aceita ou recusa pela notificação, disponível por até 60 segundos; ao aceitar, a partida abre nos dois dispositivos.
- **Pareamento rápido:** encontra outro jogador que também esteja buscando com o mesmo controle de tempo.
- **Sincronização:** o servidor Node/WebSocket valida lado, turno e regras legais usando o mesmo motor TypeScript. Lances, promoções, ofertas/reivindicações de empate, desistências e relógios são sincronizados. Os relógios online são autoritativos no servidor; o pareamento combina controles iguais e pausa ambos os relógios durante capturas até os dois clientes terminarem a animação local.
- **Reconexão:** se a conexão cair, a interface tenta reconectar e restaura a última posição da sala. O servidor mantém a vaga por 120 segundos.
- Não é necessário digitar código nem compartilhar link para jogar com amigos; a identificação interna da sala é gerenciada pelo servidor.
- **Desktop e touch:** a interface se reorganiza para telas pequenas; arraste para girar a câmera e use pinça para zoom. Para dois jogadores no mesmo computador, use perfis ou navegadores diferentes para que cada um receba uma cor.

## Controles de tempo

O lobby oferece presets de Ultrabullet (30 s), Bullet (1+0, 1+1, 2+1), Blitz (3+0, 3+2, 5+0, 5+3, 5+5), Rápidas (10+0, 10+5, 15+10, 30+0) e Clássicas (30+20, 60+0, 90+30), além de **Sem tempo** e **Personalizado**. O formato `10+5` indica 10 minutos iniciais e 5 segundos de incremento por lance. O formato selecionado acompanha partidas locais, contra IA, salas e pareamento online.

O modo online usa `src/net/MultiplayerTransport`; `WebSocketTransport` é a implementação padrão. A interface permite substituir o transporte por outro cliente WebSocket ou por uma implementação Realtime/BaaS sem acoplar a engine de xadrez ao React. Os controles de tempo valem para partidas locais, bots, desafios entre amigos e pareamento.

## Amigos e desafios

- Procure um jogador pelo nome de usuário, envie um pedido, aceite ou recuse solicitações e acompanhe quem está online.
- Desafie um amigo online pela lista com um clique; configure relógio e cor antes de enviar. Convites recebidos aparecem em qualquer página e permitem aceitar ou recusar sem código/link.
- Em partidas públicas, só o apelido e o avatar são exibidos quando a opção de compartilhamento está ativa. Amigos aceitos veem apelido e foto; bio, rating privado, senha e endereço de e-mail não são compartilhados.

## Regras e notação

O motor valida movimentos, casas atacadas, xeque, cravadas, roque, en passant (inclusive a exposição horizontal do rei), promoção, xeque-mate e afogamento. Também verifica repetição tripla/quíntupla, regras dos 50/75 lances e os casos de material insuficiente indicados no projeto. A repetição tripla e a regra dos 50 lances são reivindicáveis; quíntupla repetição e 75 lances encerram a partida automaticamente. Desistência e acordo mútuo também estão disponíveis.

A geração de SAN inclui captura, roque, promoção, desambiguação por arquivo/fileira e sufixos `+`/`#`. FEN pode carregar posições de teste com direitos de roque e en passant coerentes com o tabuleiro; fileiras excedentes, contadores malformados, reis adjacentes e direitos de roque sem Rei/Torre são rejeitados. PGN é produzido a partir do histórico SAN.

Os sons são sintetizados no navegador (sem arquivos de áudio externos) e respeitam os temas Clássico, Suave e Desligado. A animação das peças pode ser desligada, suavizada ou intensificada; a preferência de acessibilidade do sistema reduz automaticamente movimento de peças, câmera e VFX.

## Modelos 3D opcionais

Sem arquivos externos, cada peça usa geometria nativa esculpida: bases torneadas de alta resolução, proporções clássicas, cavalo com cabeça e crina, e coroas, mitra e ameias detalhadas. Brancas usam marfim polido; pretas usam obsidiana profunda. Para substituir a geometria por modelos próprios, coloque GLBs em `public/models/pieces/` com os nomes `p.glb`, `n.glb`, `b.glb`, `r.glb`, `q.glb` e `k.glb`. O carregador usa `useGLTF` e `useAnimations`, selecionando os clipes `idle`, `move`, `attack`, `hit` e `defeat` pelos estados de jogo; se um clipe não existir, usa o primeiro disponível. A animação procedural continua controlando o posicionamento e a reação de combate. Veja o guia de Blender/Mixamo em `AGENTS.md`.

Veja [AGENTS.md](./AGENTS.md) para a arquitetura, a máquina de estados e o guia Blender/Mixamo.
