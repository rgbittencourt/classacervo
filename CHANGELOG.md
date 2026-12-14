# Histórico de versões do ClassAcervo

Segue o [Versionamento Semântico](https://semver.org/lang/pt-BR/) (MAIOR.MENOR.CORREÇÃO). O número aparece no subtítulo do cabeçalho, no rodapé de créditos e no rodapé dos índices que o app gera; fica na constante `APP_VERSION` de `acervo.js` e no rodapé de `index.html`. Ao mudar a versão, altere os dois lugares e a data abaixo.

## 1.10.0 · 14/12/2026 · envio pedagógico ao ClassElenchos

- arquivos JSON selecionados podem ser enviados diretamente ao ClassElenchos;
- a transferência ocorre entre abas e remove credenciais, tokens, imagens e outros campos sensíveis;
- o ClassElenchos recebe apenas o projeto escolhido e extrai seu conteúdo textual para revisão docente.

## 1.9.1 · 05/12/2026 · portaria visual padronizada

- A tela de acesso sem licença agora segue o padrão do ClassAuthor, com o mesmo fundo, cartão, ícone, tipografia, botão coral, espaçamentos e redação.
- Cabeçalho e rodapé ficam ocultos durante a validação ou a negativa, deixando somente a orientação de acesso pelo ClassAtrium.
- Se uma sessão vencer durante o uso, o ClassAcervo retorna à mesma portaria completa e padronizada.

## 1.9.0 · 04/12/2026 · atalho licenciado para o ClassAtelier

- O botão “Abrir ClassAtelier” confirma a licença do editor no ClassClavis antes de navegar.
- Com licença ativa, mostra a validação e entra diretamente; sem licença, informa a autorização necessária.

## 1.8.0 · 04/12/2026 · CAPA protegida pelo ClassClavis

- acesso direto mostra somente a portaria e encaminha ao ClassAtrium;
- concessão curta é trocada por sessão própria de até oito horas, guardada apenas em `sessionStorage`;
- licença é revalidada periodicamente e obrigatoriamente antes de alterações no GitHub;
- páginas públicas de cursos e aulas permanecem abertas em seus repositórios de publicação.
- explica a sessão de oito horas, o cache máximo de leitura de 60 segundos e a revalidação imediata das alterações.

## 1.7.3 · 02/12/2026 · barra inferior oficial do Ecossistema Class

- Barra inferior ajustada integralmente às dimensões, tipografia, cores, logos e divisores do padrão ClassAtelier.

## 1.7.2 · 02/12/2026 · Coautoria no rodapé

- A barra inferior passa a creditar os dois desenvolvedores: Profs. Rogério Bittencourt & Luís Lindner.
- Texto e apresentação dos créditos ficam alinhados ao padrão do ClassAtelier.

## 1.7.1 · 01/12/2026 · Rodapé oficial do Ecossistema Class

- Barra inferior substituída pelo componente institucional padronizado do ClassAuthor/ClassAtrium.

## 1.7.0 · 01/12/2026 · Padrão visual ClassAuthor

- Cabeçalho, assinatura tipográfica, fundo, componentes e rodapé institucional alinhados ao padrão do Ecossistema Class.
- Acesso ao ClassAtrium incluído no cabeçalho.

## 1.6.1 · 30/11/2026 · Endereço da aplicação ClassPuente

- O botão **Configurar no Moodle** abre diretamente a aplicação publicada do ClassPuente, sem passar pela página de documentação do repositório.

## 1.6.0 · 30/11/2026 · Entrega direta ao ClassPuente

- Cada curso publicado ganhou o botão **Configurar no Moodle**, que abre o ClassPuente com o `classpuente.json` já selecionado.
- Cada aula ganhou o mesmo atalho individual, sem o professor precisar copiar endereços.
- O vínculo usa somente endereços públicos da publicação; não envia token do GitHub, senha do Moodle ou dados de estudantes.

## 1.5.1 · 26/11/2026 · Reordenar corrige o número dentro do projeto

**Corrigido**
- **Reordenar aulas** com «Renumerar os arquivos de projeto» agora corrige também o número salvo **dentro** de cada `…-ClassAtelier.json` (`meta.weekNumber` e o rótulo «Aula N»/«Semana N»), além do nome do arquivo. Antes, o ClassAtelier, ao publicar de novo, usava o número antigo e recriava o `Aula01-…` ao lado do `Aula03-…`. Como o arquivo de projeto é reenviado, gravar pode levar alguns segundos a mais em projetos grandes.

## 1.5.0 · 26/11/2026 · Reordenar aulas

**Acrescentado**
- Botão **Reordenar aulas** no cartão de cada curso: arraste as aulas (ou use as setas ↑ ↓) e grave. A **página do curso** (`index.html`) passa a listar as aulas na nova ordem, renumeradas, em um único commit. O conteúdo das aulas não é tocado.
- **Renumerar os arquivos de projeto** (marcado por padrão): os `projetos/AulaNN-…` ou `SemanaNN-…-ClassAtelier.json` ganham o número da nova posição. É deles que sai o «Semana N»/«Aula N» do cartão e é com eles que o ClassAtelier reabre a aula. Resolve números repetidos quando o curso junta conjuntos de aulas feitos separadamente (dois «Aula 1», dois «Aula 2»).
- **Renomear também os arquivos das aulas** (desmarcado por padrão): os `aula-NN.html` passam a seguir a nova ordem, e o índice acompanha. Avisa que os links já colados no Moodle mudam de aula.
- O `LEIA-ME.md` do curso, quando tem a lista «Links para o Moodle», é reordenado junto, com o título de cada aula tirado do índice.
- Prévia antes de gravar: o número novo, o nome novo do arquivo e do projeto, e um resumo do que vai mudar.
- O **Manual Class** ganhou a seção «Reordenar aulas» (Janelas, Figura 118a) e o item no cartão do curso.

**Corrigido**
- Curso organizado por aulas (projetos `AulaNN-…`) aparecia como «Semana N». Agora aparece «Aula N».
- Dois projetos com títulos parecidos não são mais atribuídos à mesma aula.

## 1.4.22 · 12/11/2026 · Manual Class: pastas, GitHub e os três apps

- O **Manual Class** ganhou o **Anexo B**: onde ficam os arquivos (pasta do projeto, GitHub e navegador), as subpastas do ClassAuthor e do ClassAtelier, a conversa entre os apps, o que o ClassAtelier publica, como o ClassAcervo lê o repositório, um exemplo de ponta a ponta e os cuidados. O ClassAcervo em si não mudou.

## 1.4.21 · 12/11/2026 · Manual Class: títulos longos na publicação

- O **Manual Class** acompanha o ClassAtelier 1.18.3 (títulos longos de aula quebram em várias linhas). O ClassAcervo em si não mudou.

## 1.4.20 · 12/11/2026 · Manual Class: publicação no GitHub

- O **Manual Class** descreve os avisos mais claros da publicação no GitHub do ClassAtelier 1.18.2. O ClassAcervo em si não mudou.

## 1.4.19 · 12/11/2026 · Manual Class: foto do autor

- O **Manual Class** registra a correção da foto do autor no Cabeçalho da aula do ClassAtelier 1.18.1. O ClassAcervo em si não mudou.

## 1.4.18 · 12/11/2026 · Manual Class: fontes/, imagens/ e imagens sugeridas

- O **Manual Class** descreve a releitura de `fontes/` e os avisos nos materiais de apoio do ClassAuthor, a nova pasta `imagens/`, a lista «Imagens sugeridas desta semana» e a nova janela «Inserir imagem no cursor» do ClassAtelier. O ClassAcervo em si não mudou.

## 1.4.17 · 04/11/2026 · Manual Class: ícones e capturas de tela

- O **Manual Class** descreve a nova busca de ícones do ClassAtelier (1.392 ícones, em português e inglês) e teve as capturas de tela refeitas. O ClassAcervo em si não mudou.

## 1.4.16 · 04/11/2026 · Manual Class: Ficha do ClassAuthor

- O **Manual Class** descreve o botão «Organizar lista» na Ficha da disciplina do ClassAuthor. O ClassAcervo em si não mudou.

## 1.4.15 · 04/11/2026 · Manual Class: referências pela NBR 6023:2025

- O **Manual Class** passa a descrever as referências conforme a **ABNT NBR 6023:2025** (endereço sem « < > », obra sem autor sem negrito, lei com a data em negrito, «[ano]» no lugar de «[s. d.]») e que, no ClassAtelier, só o botão «Organizar lista» corrige. O ClassAcervo em si não mudou.

## 1.4.14 · 04/11/2026 · Manual Class: referências ABNT

- O **Manual Class** descreve que o título da referência sai sempre em negrito e que o que falta aparece como «[título]», «[ano]» e «Acesso em: [dia mês ano].». O ClassAcervo em si não mudou.

## 1.4.13 · 04/11/2026 · Manual Class: referências ABNT

- O **Manual Class** descreve as novas correções das referências (entidade como autor, sem editora, «[ano]» e «Acesso em: [dia mês ano]» à vista). O ClassAcervo em si não mudou.

## 1.4.12 · 04/11/2026 · Manual Class: referências ABNT

- O **Manual Class** descreve que a correção automática desfaz negrito fora do título e arruma espaços, pontuação e caixa. O ClassAcervo em si não mudou.

## 1.4.11 · 04/11/2026 · Manual Class: ClassAuthor 1.15.2

- O **Manual Class** passa a citar o ClassAuthor 1.15.2 (referências corrigidas também na Ficha da disciplina e na leitura da semana). O ClassAcervo em si não mudou.

## 1.4.10 · 04/11/2026 · Manual Class: capa atualizada

- A capa do **Manual Class** mostrava as versões da primeira edição, a data de 30/10/2026 e 105 capturas. Agora traz as versões atuais dos três aplicativos, a data e as 115 capturas de tela. O ClassAcervo em si não mudou.

## 1.4.9 · 04/11/2026 · Manual Class atualizado

- O **Manual Class** descreve a correção automática das referências (negrito do título e autor) do ClassAtelier 1.17.0 e do ClassAuthor 1.15.0. O ClassAcervo em si não mudou.

## 1.4.8 · 04/11/2026 · Manual Class atualizado

- O **Manual Class** descreve as referências na ABNT do ClassAtelier (1.16.0) e do ClassAuthor (1.14.0). O ClassAcervo em si não mudou.

## 1.4.7 · 04/11/2026 · Manual Class atualizado

- O **Manual Class** descreve o quadro único «Acesso ao ClassAuthor» do ClassAtelier (1.15.1). O ClassAcervo em si não mudou.

## 1.4.6 · 04/11/2026 · Manual Class atualizado

- O **Manual Class** descreve os interruptores do bloco Vídeo do ClassAtelier (1.15.0). O ClassAcervo em si não mudou.

## 1.4.5 · 04/11/2026 · Manual Class atualizado

- O **Manual Class** descreve o resumo do vídeo do ClassAtelier (1.14.0). O ClassAcervo em si não mudou.

## 1.4.4 · 04/11/2026 · Manual Class atualizado

- O **Manual Class** descreve a legenda sincronizada do bloco Vídeo (ClassAtelier 1.13.0). O ClassAcervo em si não mudou.

## 1.4.3 · 03/11/2026 · Manual Class atualizado

**Acrescentado**
- O **Manual Class** que o app guarda ganhou o alinhamento do texto do Parágrafo (ClassAtelier 1.12.0). O ClassAcervo em si não mudou; o número sobe para o app instalado guardar o manual novo.

## 1.4.2 · 03/11/2026 · Manual Class atualizado

**Acrescentado**
- O **Manual Class** que o app guarda (e que abre sem internet) ganhou as seções «Chaves de API próprias» e «Passar o ClassAuthor para outro professor» (ClassAuthor 1.12.0 e ClassAtelier 1.11.0). O ClassAcervo em si não mudou; o número sobe para o app instalado guardar o manual novo.

## 1.4.1 · 03/11/2026 · Manual Class atualizado

**Acrescentado**
- O **Manual Class** que o app guarda (e que abre sem internet) foi atualizado: descreve as miniaturas, o «Alterado há …», a situação do site, o «Testar links» e o «Relatório para o Moodle», além das novidades do ClassAuthor e do ClassAtelier. A versão do `sw.js` mudou para o app instalado trocar o manual antigo pelo novo.

## 1.4.0 · 03/11/2026 · Relatório para o Moodle

**Acrescentado**
- Botão **Relatório para o Moodle…** na lista de cursos: escolha um ou vários cursos e o ClassAcervo reúne, de uma vez, os **links de todas as aulas** (para criar os Recursos URL) e os **fóruns** que as aulas trazem.
- Os fóruns são lidos de dentro das aulas publicadas (o projeto vai embutido no arquivo da aula). Cada um aparece como **Já criado** (com o endereço que foi colado no bloco) ou **A criar no Moodle** (bloco sem endereço, ou com o «https://» de modelo). Para os que faltam, o relatório traz o **nome e a descrição** (pergunta, prazos, regras e critérios) prontos para copiar.
- Botões para **copiar** os links das aulas e a lista de fóruns a criar, e para **baixar** o relatório em **.txt** ou **.csv** (planilha, com acentos corretos no Excel).

**Observação**
- Só lê o repositório; não altera nada. Páginas que não são aulas do ClassAtelier aparecem como «sem leitura» (não têm lista de fóruns). Aula publicada antes de o bloco de fórum receber o endereço mostra o fórum como «A criar» até ser publicada de novo.

## 1.3.0 · 03/11/2026 · Ver o que está publicado

**Acrescentado**
- **Miniatura** de cada curso no cartão: uma prévia reduzida da página real do curso no GitHub Pages (clicar abre o site). O botão **Miniaturas: sim/não** liga e desliga; a escolha fica neste navegador.
- Chip **Alterado há …** em cada curso: data do último commit que mexeu na pasta (o texto do commit aparece ao pousar o mouse).
- Chip de situação do site no topo da lista: **Site em dia**, **Publicando…**, **Site um pouco atrás do repositório** ou **Última publicação falhou**, lido do último build do GitHub Pages.
- **Testar links** em cada curso e **Testar todos os links** no topo: abre a página do curso e cada aula e marca **No ar**, **Não encontrada** (404), **Sem resposta** ou **Erro NNN**, com o resumo «2 de 3 links no ar». Ao pousar o mouse no «No ar» aparece a data da versão publicada.

**Observação**
- O teste só lê (pedido `HEAD`); não altera nada. Em site privado ou sem conexão o resultado é «Sem resposta».

## 1.2.1 · 03/11/2026 · Manual Class dentro do app

**Acrescentado**
- Botão **Manual ↗** no cabeçalho: abre o Manual Class numa aba nova, direto no capítulo do ClassAcervo. O manual fica na pasta `manual/` do repositório e o app instalado também o guarda, então ele abre sem internet.

**Mudou**
- O título da aba do navegador segue o padrão dos três apps: «ClassAcervo - Cursos publicados».

## 1.2.0 · 29/10/2026 · instalável e sem dados do autor na tela

**Acrescentado**
- **Instalar app**: o ClassAcervo pode ser instalado como aplicativo no computador (Chrome e Edge), no tablet e no celular (Android: Chrome/Edge/Samsung Internet; iPhone e iPad: Safari, em «Adicionar à Tela de Início»; Mac: Safari, «Adicionar ao Dock»). O botão **Instalar app** do cabeçalho abre o instalador do navegador quando ele oferece, ou mostra o passo a passo do aparelho; some quando o app já está instalado.
- Manifesto completo (ícones 192 e 512, comuns e *maskable*, categorias, idioma) e *service worker* (`sw.js`) que guarda só a «casca» do app: abre mesmo sem conexão, mas para trabalhar continua precisando de internet e do token. As chamadas ao GitHub nunca passam por ele nem ficam guardadas.

**Mudou**
- Os campos de conexão começam **vazios** e os exemplos dentro deles são neutros («sua-conta», «seu-repositorio»); nenhuma conta, repositório ou pasta do autor aparece como valor ou como exemplo (o mesmo vale para os exemplos nas mensagens e no índice gerado). Ficam apenas os créditos de autoria do rodapé.
- **Lembrar** agora guarda conta, repositório **e** token, só se a pessoa marcar a caixa. Sem marcar, nada é gravado no navegador: os dados valem só enquanto a aba estiver aberta (antes, conta e repositório eram sempre lembrados).

## 1.1.0 · 29/10/2026 · endereço próprio

O ClassAcervo ganhou repositório e endereço próprios: **https://rgbittencourt.github.io/classacervo/** (antes: `…/classatelier/acervo/`).

- Nenhuma função mudou. O que mudou foi a casa: este repositório traz o app com as marcas, as fontes e o manifesto de que ele precisa, sem depender das pastas do ClassAtelier.
- O botão **ClassAtelier ↗** agora aponta para `https://rgbittencourt.github.io/classatelier/`.
- **Não exige ação:** o endereço novo está na mesma origem (`rgbittencourt.github.io`), então o repositório lembrado e, se você marcou, o token continuam salvos no navegador. Quem instalou o app a partir do endereço antigo precisa instalar de novo a partir do novo.
- No ClassAtelier, `…/classatelier/acervo/` passou a redirecionar para cá, então links antigos continuam funcionando.

## 1.0.0 · 29/10/2026 · primeira versão de produção

Administra os cursos publicados no GitHub Pages direto do navegador, falando com a API do GitHub (sem servidor).

- Conexão por conta, repositório, branch e token do GitHub (o token fica só no navegador).
- Abas **Cursos** e **Todos os arquivos**; links das aulas e **Copiar todos os links (lista para o Moodle)**.
- **Renomear/mover**, **Duplicar**, **Excluir** (com confirmação digitando o nome, e exclusão em lote), cada operação em um único commit.
- **Gerar índice do site** em qualquer pasta e **Consertar links do índice** de cursos renomeados.
- Chip do GitHub Pages (liga o Pages se estiver desligado); botão **ClassAtelier ↗**; instalável como aplicativo.

**Ainda não verificado:** as operações foram testadas contra uma simulação da API do GitHub, não contra o repositório real.
