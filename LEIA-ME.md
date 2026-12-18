# Brito Imóveis — como instalar (Windows)

## Como instalar (Windows)
1. Abra https://github.com/corretorgeovanebrito-bit/brito-imoveis/releases/latest
2. Em **Assets**, baixe o arquivo `Brito-Imoveis-Setup-...exe` e abra.
3. Se o Windows mostrar "O Windows protegeu seu computador", clique em **Mais informações** e depois em **Executar assim mesmo**. Isso acontece porque o programa ainda não tem assinatura digital paga; é normal.
4. Termine a instalação. O ícone "Brito Imóveis" aparece na área de trabalho.

## Como atualizar
No programa, vá em **Configurações → Atualização do programa** e clique em **Verificar atualização**. Se houver versão nova, clique em **Baixar atualização** e depois em **Reiniciar e atualizar**. Os seus dados (clientes, interessados, chaves) continuam como estavam. O programa também verifica sozinho ao abrir e avisa no topo da tela.

## Para quem for mexer no código (opcional)
Precisa do Node.js (nodejs.org, versão LTS). Na pasta do projeto: `npm install`, `npm run teste` e `npm start`.

## Colocar a IA
No programa, aba **Configurações**:
1. Escolha Claude, ChatGPT ou Muse (Meta).
2. Cole a chave da API (Claude: console.anthropic.com → API Keys. OpenAI: platform.openai.com → API keys. Muse: dev.meta.ai, na Meta Model API).
3. Defina o **limite mensal** em dólares. Quando chegar nele, a IA para sozinha.
4. Clique em **Testar IA**.

Para o ChatGPT, preencha também o nome do modelo (veja o nome atual no site da OpenAI). Para a Muse, o modelo já vem como `muse-spark-1.1`; se a Meta indicar um mais novo, troque o nome.

## Comandar pelo Claude Desktop
1. Instale o Claude Desktop (claude.ai/download).
2. Em Configurações → Desenvolvedor → Editar configuração, cole o bloco que aparece em **Configurações → Conectar ao Claude Desktop** no programa. Ele já vem com o caminho certo e não precisa do Node.js.
3. Reinicie o Claude Desktop. Com o Brito Imóveis aberto, peça: "cadastra o João Silva, quer comprar sítio até 5 alqueires perto de Guaxupé...".

O conector só funciona com o programa aberto.

## Recursos extras (Configurações)
- **YouTube:** crie uma chave gratuita da API do YouTube Data v3 no Google Cloud, cole em Configurações e liste os canais (@canal) ou links de vídeo. Na aba Busca, "Ler comentários do YouTube".
- **Comentários sem resposta nos seus perfis:** precisa de um token de acesso da Meta (Graph API) com permissão para ler comentários da sua página do Facebook e do seu Instagram profissional, mais os IDs da página e do Instagram. É a parte mais trabalhosa de configurar e não foi testada com a Meta de verdade; se der erro de permissão, me mande a mensagem.
- **Busca automática:** na aba Busca, salve uma busca e marque "automática". Ela roda a cada 24 horas enquanto o programa estiver aberto e avisa o que for novo. Gasta créditos a cada vez.
- **Página de captação:** preencha o WhatsApp da imobiliária, salve e clique em "Baixar página de captação". Publique o arquivo `captacao.html` onde quiser.

## Onde ficam os dados
`%APPDATA%\brito-imoveis` (arquivo `dados.json`, mais um backup por dia). As chaves de API ficam nesse mesmo arquivo, só neste computador. Não compartilhe a pasta.

## Limites desta versão
- O WhatsApp abre com número e texto prontos; você aperta enviar. Envio automático (API do WhatsApp Business) é uma etapa futura e só vale para clientes que já falaram com você.
- A varredura usa só a busca na web da IA em publicações públicas. A data da publicação nem sempre é encontrada (o lead fica "Incerto").
- A Muse está em prévia pública e o acesso pode depender do país e da conta. O programa tenta a busca na web e, se ela recusar, responde sem busca (a varredura fica mais fraca).
- O nome do modelo e da ferramenta de busca do Claude estão em Configurações/`core/store.js` e podem precisar de ajuste se a Anthropic mudar. Se aparecer erro de modelo ou de ferramenta, me avise.

## Contratos
Aba **Contratos**: 6 modelos (autorização de venda, venda com exclusividade, promessa de compra e venda, locação residencial, locação comercial, avaliação). Os dados da empresa já vêm preenchidos (confira e complete o endereço, e-mail e PIX no bloco "Dados da empresa"). O que faltar aparece em amarelo. Imprima ou salve em PDF e envie pelo WhatsApp.
**Importante:** são modelos. Peça a um advogado de direito imobiliário (ou ao jurídico do CRECI/sindicato) para revisar uma vez antes de usar com clientes.

## Imóveis captados
Aba **Imóveis**: cadastre o imóvel, fotos, proprietário, comissão, corretor parceiro (divide a comissão) e situação. Cada imóvel tem: compradores que combinam, ficha pronta para o cliente (sem dados do dono e sem comissão) e atalho para o contrato.

## Redes sociais
Aba **Redes**: Facebook, Instagram, YouTube, TikTok e Kwai.
- Facebook e Instagram (seus perfis): lê os comentários, separa os interessados, escreve a resposta com o link do seu WhatsApp e publica **só quando você aprova**, um comentário por vez (máx. 30 por hora).
- YouTube: lê os comentários dos seus canais; a resposta você cola no YouTube.
- TikTok e Kwai: essas redes não liberam os comentários por programa. Use o print (aba Assistente).
- Publicar imóvel: a IA escreve a legenda de cada rede. No **Facebook (página)** publica direto, com fotos, depois que você aprova (máx. 10 por dia). Nas outras, copie a legenda e poste pelo celular.

## Agenda e avisos
Aba **Agenda**: visitas, assinaturas, reuniões e avaliações. O programa avisa na tela e com notificação do Windows **24 horas e 1 hora antes** (padrão). Você muda os avisos por compromisso ou nos "Avisos padrão" (30 min, 7 dias ou o horário que quiser) e pode desligar. Também prepara o WhatsApp de lembrete para o contato (com o nome dele) e para pessoas extras que você cadastrar; você aperta enviar. "Pôr no calendário do celular" baixa um arquivo que o celular entende. Os avisos só saem com o programa aberto.

## Pelo celular (Claude)
Com o conector, você pode pedir: cadastrar imóvel, criar compromisso ("visita ao sítio X amanhã às 9h com o João") e divulgar um imóvel (descrição, legendas das redes e publicação no Facebook).

## Aparência e backup na nuvem
**Configurações → Aparência:** escolha um tema pronto ou as suas cores, o nome e a foto do topo.
**Configurações → Backup na nuvem:** instale o "Google Drive para computador" (ou OneDrive/Dropbox), abra o programa, escolha a pasta do Drive e toque em "Salvar e fazer backup agora". Depois disso a cópia é automática (a cada alteração e uma por dia, guardando 30 dias). As chaves de API não vão para a nuvem. Para restaurar num computador novo: instale o programa, escolha a mesma pasta e toque em "Restaurar do backup".

## Assistente (IA que usa o programa todo)
Na aba **Assistente** você conversa: pergunta (agenda, compradores, imóveis, resumo) ou manda fazer (cadastrar, agendar, montar contrato, escrever legendas e mensagens, publicar no Facebook, rodar busca). A IA propõe e você toca em **Permitir**. Em "Ações do programa" você pode deixar que ela faça sozinha o que é só interno. Publicar, responder comentário e rodar busca (gasta crédito) sempre pedem permissão.

## Licenças para parceiros

- O administrador (você) gera as chaves em Configurações → "Sou o administrador: gerar minhas chaves". Guarde o arquivo `chave-admin.json` em local seguro (faça cópia). Nunca envie a chave privada a ninguém.
- O parceiro instala, vê o "código do computador" e envia com o e-mail dele. Você gera a chave na aba **Licenças** (e-mail + código + dias) e envia. Cada chave vale para 1 e-mail e 1 computador.
- Suspender: botão **Bloquear**. Vale quando o programa do parceiro abre com internet (tolerância de 7 dias sem internet).
- A trava só passa a valer depois que a chave pública do administrador é embutida em `core/licenca.js` (`CHAVE_PUBLICA`).

## Finanças

Aba **Finanças**: entradas (comissões) e saídas, contas da imobiliária e pessoais (separadas ou juntas), imposto estimado automático nas comissões, divisão sugerida (reserva, contas, investir, metas, lazer), metas e conversa com a IA de educação financeira. Os dados ficam só no computador (só vão ao backup da nuvem se você marcar em Ajustes financeiros). O imposto é estimativa: confirme a alíquota com o contador. A IA não indica produtos de investimento.

## Restrição ao setor imobiliário

O programa só pesquisa e responde sobre imóveis urbanos e rurais e o trabalho do corretor (clientes, contratos, agenda, divulgação, comissões e finanças dele). A regra fica em `core/escopo.js` e vale em todos os pontos de entrada: Assistente, comandos, busca com IA, busca manual, contratos, agenda, mensagens, legendas e finanças. A checagem acontece antes de chamar a IA ou a internet; a IA também recebe uma regra permanente que ignora pedidos para mudá-la. As tentativas bloqueadas aparecem em Configurações.

## Conectar ao Claude (extensão)

Em Configurações → "Conectar ao Claude" há o botão **Baixar extensão**. O arquivo `GBI-IMOB.mcpb` é aberto com duplo clique e o Claude Desktop instala sozinho. Ele usa o seu plano do Claude (sem chave de API) e precisa do GBI IMOB aberto. Gerado por `core/mcpb.js`.

## Finanças: fluxo de caixa, calculadora e notas

- **Fluxo de caixa:** entrou, saiu e saldo por período (hoje, 7 dias, mês, ano ou datas livres), com saldo dia a dia, relatório para imprimir/PDF e planilha CSV.
- **Anotar com a IA:** escreva "recebi 3500 de comissão, gastei 180 de gasolina" e ela lança no caixa.
- **Data e hora:** vêm do relógio do computador e ficam gravadas em cada lançamento.
- **Notas fiscais e recibos:** botão "📎 Nota" em cada lançamento (PDF, foto, XML ou TXT, até 8 MB). Ficam só no computador, na pasta `notas` dos dados do programa, e não vão para o backup na nuvem.
- **Calculadora** e cálculo rápido de comissão (valor × %).

## Recibo, comprovante e comando de estudo

- Em Finanças: **Recibo e comprovante** (valor por extenso, dados da imobiliária, imprimir ou salvar em PDF). Não é nota fiscal, que só a prefeitura/SEFAZ emite. O comprovante sai marcado "sem valor fiscal".
- Em Configurações: **Ensinar outra IA a usar o programa**. Copie o comando e cole nas instruções do ChatGPT, Muse ou outra IA.
- O conector do Claude agora também lança e consulta o caixa (`bm_caixa_lancar`, `bm_caixa_fluxo`).

## Redes: logos, WhatsApp e site

- Cada rede (Facebook, Instagram, YouTube, TikTok, Kwai, LinkedIn, WhatsApp) e o seu site aparecem com o ícone na aba Redes.
- **Botão verde do WhatsApp** no canto da tela: abre o WhatsApp Web dentro do programa (janela própria, a sessão fica salva; você entra uma vez com o QR code). O programa escreve as mensagens e você aperta enviar. Não há envio nem leitura automática: o WhatsApp bloqueia números que usam robô.
- Ícones das marcas: Font Awesome Free (licença CC BY 4.0, https://fontawesome.com/license/free). O ícone do Kwai é um desenho próprio.

## Mais fácil para leigos

- Frase simples no topo de cada tela explicando para que ela serve.
- "Primeiros passos" na tela do Assistente: lista com marcação automática e botão "Fazer agora".
- Configurações em seções que abrem e fecham, com as mais usadas primeiro. Nenhuma ferramenta foi removida.

## Instalar no Claude Desktop com um clique

Em Configurações › Conectar ao Claude, o botão **Instalar no Claude Desktop (automático)** escreve o conector no arquivo `claude_desktop_config.json` (faz cópia de segurança `.gbi-backup` e não apaga o que já existe). Depois é fechar o Claude Desktop por completo e abrir de novo. O arquivo `.mcpb` continua disponível, mas só abre com duplo clique se o Claude Desktop estiver instalado.

## Robozinho (v0.23.0)
Na tela Assistente, sem IA conectada, um robozinho entende comandos comuns (cadastrar, agenda, finanças, buscas, mensagens de WhatsApp, contratos) e ensina como usar o programa. Botão 🎤 para falar (ou Windows + H). Publicações só com o botão Permitir.

## Imobzinho (v0.24.0)
Mascote assistente no canto da tela (arrastável; minimizar vira botão redondo; esconder deixa uma aba na borda; Alt+I abre). Texto ou voz. Executa os comandos nas telas reais (Busca, Agenda, Finanças, Contratos...). Contrato assistido: puxa dados do imóvel e do cliente, pergunta o que falta um dado por vez e abre o contrato preenchido. Imagem do mascote: ui/imobzinho.png.
