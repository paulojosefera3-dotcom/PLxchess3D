# Guia de arquitetura — PLxchess3D

## Estrutura

- `src/chess/`: motor puro em TypeScript; mantém posição, movimentos legais, SAN, FEN, PGN, empates e IA. `ai.worker.ts` é o ponto de entrada opcional do Web Worker; `aiClient.ts` adapta o worker para a interface sem adicionar dependência React ao motor. Não importe React, Zustand, Three.js ou módulos da interface aqui.
- `src/combat/`: tipos, arquétipos medievais e reducer puro da coreografia de captura.
- `src/scene/`: tabuleiro e personagens em React Three Fiber, câmera, VFX e cena de duelo.
- `src/store/`: orquestração da partida em Zustand. O `useFrame` lê o snapshot do store diretamente para movimento/câmera e não altera o estado React a cada frame.
- `src/ui/`: HUD, histórico SAN, promoção e importação/exportação FEN.
- `src/net/`: contrato `MultiplayerTransport`, protocolo serializado, transporte WebSocket e ponte para o store. A camada de rede enfileira lances recebidos enquanto a animação local ainda está em andamento.
- `src/auth/`: perfil local em Zustand persistido no navegador, tipos de conta e otimização de imagens locais para avatar quadrado WebP.
- `server/index.ts`: servidor HTTP e WebSocket autoritativo para contas, perfis, histórico/ELO, amizades, pedidos/convites, salas, matchmaking, reconexão e validação de lances; em produção também entrega os arquivos compilados de `dist/`.
- `public/models/pieces/`: modelos GLB opcionais; sem eles, renderiza as peças geométricas procedurais.

## Fluxo de uma jogada

```text
IDLE_SELECTION
       │ lance legal
       ▼
 MOVING_PIECE ───── lance sem captura ─────► TURN_END ─► IDLE_SELECTION
       │ captura
       ▼
 COMBAT_INTRO ─► COMBAT_CLASH ─► COMBAT_RESOLUTION ─► TURN_END
       │                │                 ▲
       └────── PULAR LUTA ────────────────┘
                                                │ resultado terminal
                                                ▼
                                            GAME_OVER
```

`src/combat/stateMachine.ts` é a fonte das transições e ignora eventos fora do estado esperado. O store mantém a intenção de lance durante a animação; em `COMBAT_RESOLUTION` aplica exatamente uma vez o lance legal ao motor, remove o defensor e finaliza a posição do atacante. Um lance sem captura é aplicado após o movimento e não visita estados de combate. `COMBAT_INTRO`, `COMBAT_CLASH` e `COMBAT_RESOLUTION` pausam o relógio; a opção de pular encaminha diretamente a `COMBAT_RESOLUTION` sem pular a aplicação do lance.

O salto automático pode ser configurado antes da captura. Todos os callbacks de animação são guardados pela transição de estado, de modo que um callback tardio não reaplica o lance depois de o combate ter sido pulado.

## Rede e sincronização

```text
HUD ── MultiplayerTransport ── WebSocket ── servidor autoritativo
                                      │              │
                                      │     valida turno + engine
                                      ▼              ▼
                           eventos de lance ── Position/FEN
                                      │
                       fila local de animações R3F
```

- A interface pública `MultiplayerTransport` separa o cliente React do protocolo de conexão. Para trocar WebSocket por Realtime/BaaS, implemente o mesmo contrato e injete a implementação no ponto único `multiplayerTransport`.
- O servidor recebe apenas intenção de lance; ele verifica a cor associada ao socket, turno, promoção e lista legal calculada pela engine, aplica o lance e transmite a posição autoritativa.
- Clientes não aplicam o lance ao tabuleiro antes da confirmação do servidor. Depois da confirmação, cada dispositivo executa `src/combat/` localmente; lances que chegam durante uma cutscene ficam enfileirados até `IDLE_SELECTION`.
- Desafios entre amigos são endereçados pelo nome de usuário autenticado, não por código/link. O desafiante escolhe controle de tempo e preferência de cor antes de enviar; o convite expira em 60 segundos. Ao aceitar, o servidor cria a sala e atribui cada cor; códigos internos só existem para retomada de conexão e não são mostrados na interface.
- Identidade persistida por navegador permite retomar a mesma vaga. O servidor informa desconexão e aceita reconexão da vaga por 120 segundos.
- Nome de usuário e senha são verificados no servidor; senhas usam `scrypt` e salt aleatório. Tokens aleatórios são entregues ao cliente, mas somente hashes e datas de expiração de 30 dias são persistidos. O navegador guarda perfil/avatar e token para reconexão. Limites por conexão protegem mensagens e tentativas de autenticação contra abuso básico.
- `server/data/players.json` é o armazenamento local de desenvolvimento e usa gravação atômica; o diretório está ignorado pelo Git. Em hospedagem sem disco persistente, configure `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` para usar a tabela privada `public.chessbound_accounts` criada por `server/supabase.sql`. A chave secreta só pode existir no servidor. `REQUIRE_DURABLE_ACCOUNT_STORAGE=true` faz o processo falhar ao iniciar se o banco durável não estiver configurado; `/api/health` informa provedor, prontidão e durabilidade sem revelar segredos.
- A porta WebSocket valida a origem do navegador, aceita apenas `/` ou `/ws`, limita cada mensagem a 256 KiB, desativa compressão por mensagem e limita a quantidade de conexões. Cabeçalhos HTTP restringem framing, permissões do navegador e referrer. Esses limites são barreiras básicas; rate limits em memória não substituem proteção distribuída contra ataques.
- Os perfis do lobby são sincronizados ao aceitar o desafio; edições são transmitidas ao oponente em tempo real. No resultado, o servidor registra os dois históricos e calcula ELO com K=32 e base inicial de 1200.
- O servidor é a autoridade dos relógios online. `Room` guarda o controle, os dois tempos restantes e a cor ativa; o servidor atualiza snapshots do relógio, declara derrota por tempo e só pareia jogadores com tempos iniciais e incrementos iguais. Ao aceitar uma captura, pausa os relógios e os retoma após `turn-animation-done` dos dois clientes; há retomada de segurança após 8 segundos para clientes que não confirmem a animação.
- `src/chess/timeControls.ts` centraliza presets e validação de relógios personalizados. Os controles estão disponíveis em partidas locais, contra IA, desafios e pareamento; partidas locais pausam o relógio durante `COMBAT_*`.
- `npm run dev` inicia Vite e o servidor WebSocket local. Em produção, `render.yaml` publica um único serviço Node: o servidor atende a interface compilada, a API de saúde e WebSocket no mesmo domínio, usando `PORT` e WSS automático. O cliente usa `VITE_MULTIPLAYER_URL` apenas quando houver um endpoint separado; no Render ele conecta no mesmo domínio.
- A configuração gratuita do Render suspende serviços ociosos e não oferece disco persistente. Sem Supabase configurado, contas são temporárias e a interface exibe um aviso em produção. O Supabase Free mantém banco de 500 MB, mas pode pausar projetos sem atividade por sete dias; monitore cotas e faça backup antes de divulgar. Salas, matchmaking e relógios continuam na memória deste único processo e são encerrados em reinícios. Várias instâncias exigem banco/coordenador compartilhado também para as partidas ao vivo; não aumente instâncias mantendo estado local.

## Conteúdo gratuito e aparência

- Partidas, aulas, problemas, análises locais e temas ficam disponíveis para todos os jogadores.
- src/store/useLearningStore.ts guarda preferências locais de tabuleiro, peças e som. Ao adicionar temas, atualize o seletor de Configurações e aplique o tema tanto ao tabuleiro quanto às cenas de combate.
- Avatares de imagem devem ser redimensionados/otimizados no cliente e respeitar o limite aceito pelo servidor em validProfileFields.
- O conjunto Napoleônico destaca o cavalo com bicórnio e pluma; os acabamentos de material também acompanham o conjunto escolhido.
- `src/ui/AccountAccessPage.tsx` mantém telas separadas para entrar e criar conta; `AccountPanel.tsx` divide o cadastro em credenciais e perfil. `FriendsPage.tsx` cuida de pedidos, presença e configuração de desafios diretos; `FriendChallengeInbox.tsx` mostra convites em qualquer página.

## Convenções de código

- Use nomes de casas algébricas (`e4`) na API; o índice interno de 0 a 63 começa em `a1`.
- O tabuleiro guarda peças imutáveis (`color` + `type`). Gere candidatos e filtre os lances que deixam o próprio rei atacado antes de entregar movimentos à interface.
- O estado de combate vive no Zustand/reducer, não em `useFrame`. O relógio monotônico em `src/combat/timeline.ts` aplica hitstop sem disparar atualizações do React. No loop de renderização, mutações ficam restritas a refs de Three.js.
- Respeite `pieceAnimation` e `prefers-reduced-motion` ao renderizar movimento procedural, clipes GLB, câmera e VFX. Sons devem continuar opcionais e falhas no áudio nunca podem bloquear um lance.
- Os impactos e pontos de hitstop ficam declarados nos arquétipos de `src/combat/archetypes.ts`; combos podem ter mais de um marco de impacto. A timeline avança sem atualizar React e o prazo do store inclui cada hitstop.
- O arraste captura o ponteiro no canvas, projeta a posição sobre um plano do tabuleiro e escreve o snapshot transitório em `src/scene/boardInteraction.ts`. O `useFrame` move apenas o grupo visual; ao soltar, a camada de interface envia um destino apenas se estiver na lista de lances legais. A seleção por clique continua disponível.
- `CameraRig` configura uma vista superior fixa: câmera perpendicular ao tabuleiro, sem OrbitControls, dolly ou tremor. A opção local de virar o tabuleiro troca a orientação das casas sem deslocar a câmera.
- As peças nativas de `src/scene/pieces/` usam perfis torneados suavizados, materiais físicos de marfim/obsidiana e silhuetas detalhadas por papel. Um GLB em `public/models/pieces/` continua tendo prioridade quando disponível.
- Tipos públicos ficam em `types.ts`; prefira `import type` quando o import só for usado pelo compilador.
- Rode `npm test` para regras e `npm run build` para validação TypeScript/Vite.

## Blender / Mixamo → GLB

1. **Escala e pivô:** use Blender Units em metros; modele o personagem em cerca de 2–2,4 unidades de altura, com origem/pivô no centro dos pés sobre o plano do chão. A cena aplica escala visual ao modelo, então mantenha uma escala consistente entre as seis peças.
2. **Orientação:** use Y como vertical. Oriente a frente do personagem para `-Z` no arquivo; o tabuleiro pode girar o grupo para que os combatentes fiquem frente a frente. Aplique rotação/escala (`Ctrl+A`) antes da exportação.
3. **Rig:** aplique transformações ao armature e malha, confira pesos em pose extrema e mantenha o esqueleto centrado no pivô. Evite animação de deslocamento global: os clipes devem ser **In Place**.
4. **Mixamo:** baixe cada ação com skin apenas na primeira exportação; escolha `Without Skin` para as ações seguintes do mesmo esqueleto. Use deslocamento zero/In Place. Renomeie as ações no Blender para `idle`, `move`, `attack`, `hit` e `defeat` (minúsculas, sem sufixo numérico).
5. **NLA Editor:** para exportar vários clipes num GLB, empurre cada Action para uma faixa/strip NLA com o nome padrão correspondente. Evite strips sobrepostas, confirme que cada ação começa no frame zero e ative a exportação das animações/NLA strips no exportador glTF.
6. **Exportação:** use `File → Export → glTF 2.0`, formato **GLB**, inclua a malha, armature, skins e animações. Faça bake das animações, habilite os dados de animação e não exporte câmeras/luzes de autoria. Prefira texturas PNG/WebP incorporadas e materiais PBR simples; o código do jogo aplica iluminação toon à geometria procedural.
7. **Instalação:** grave um arquivo por tipo em `public/models/pieces/`: `p.glb` (Peão), `n.glb` (Cavalo), `b.glb` (Bispo), `r.glb` (Torre), `q.glb` (Rainha), `k.glb` (Rei). O carregador reconhece os clipes pelo nome e usa `idle` para o estado de espera. Mantenha as animações no lugar; movimento de raiz pode dessincronizar o modelo da casa no tabuleiro.
8. **Verificação:** confira o pivô, orientação, escala, materiais e animação em um visualizador glTF antes de substituir o arquivo. Se um GLB não existir, a peça procedural continua disponível automaticamente.
