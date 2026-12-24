[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · [Español](README.es.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

# XueHang · Plataforma de gestão educacional

CRM e sistema de gestão educacional de código aberto para escolas de japonês, cursos preparatórios, reforço escolar e formação profissional. A equipe acompanha o aluno do primeiro contato à publicação das notas. Pelo celular, o aluno consulta horários, entrega tarefas e faz solicitações.

Preparatório no Japão (padrão), reforço escolar na China, idiomas e modelo geral simplificado. Personalize exames, certificados, disciplinas, campos e listas. Uma nova importação preserva os dados existentes. Importe também as disciplinas ministradas com um clique e edite-as depois.

Guias em chinês: [Recursos](docs/功能介绍.md) · [Guia de uso](docs/使用指南.md) · [Implantação](docs/部署指南.md)

![Painel](docs/screenshots/en/dashboard.png)

## Destaques

Os recursos a seguir vêm desativados por padrão. Ative cada um separadamente em “Regras de negócio”: **Ativar gestão por período letivo** · **Ativar gestão de residência** · **Controlar horas de trabalho parcial** · **Ativar faturas e recibos** · **Ativar boletim**. Para ativar as notificações do LINE, acesse “Configurar notificações do LINE”.

- **Modelos por segmento** — Na instalação, escolha entre 10 modelos: preparatório no Japão, escola de japonês, universidade ou escola profissionalizante, reforço escolar no Japão, reforço escolar na China, escola de idiomas, estudos na Europa e na América do Norte, artes e música, formação e certificação profissional e um modelo geral simplificado. Você pode importar o modelo novamente a qualquer momento e aproveitar a importação para ativar recursos recomendados, como a gestão de residência e a gestão por período letivo.
- **Gestão de notas** — Crie avaliações mensais, simulados, provas intermediárias e finais com modelos por disciplina. Cole notas do Excel e calcule o resultado por soma, média ou entrada manual. Confira classificação, médias, aprovação, distribuição e evolução individual. Exporte para Excel e publique no portal.
- **Exames e certificados** — Configure níveis, pontuação máxima, disciplinas, número de tentativas e meses fixos para JLPT, EJU, IELTS (média), TOEFL, Zhongkao, Gaokao e CET.
- **Cadastro personalizável** — Defina a visibilidade, a obrigatoriedade e o nome de cada campo. Troque, por exemplo, “Escolaridade” por “Série” e “Escola de idiomas” por “Escola atual”.
- **Do contato à matrícula** — Assuma contatos da lista compartilhada e acompanhe conversas, cadastro, pacotes de aulas, pagamentos e reembolsos.
- **Reserva de salas** — Aulas em grupo, individuais (VIP) e outras reservas usam a mesma agenda. Repita aulas toda semana ou a cada algumas semanas, evitando feriados, com verificação de conflitos de sala, professor e aluno.
- **Avisos de alteração e assinatura de calendário** — Alunos e professores são avisados quando uma aula é adicionada, movida ou cancelada, com as alterações relacionadas em uma só mensagem. O horário pode ser adicionado ao Google, Outlook ou Apple Calendar.
- **Saldo de horas** — Confira horas individuais totais, confirmadas, pendentes e restantes. O aluno pode confirmar ou a escola pode ativar a confirmação automática após a aula.
- **Serviços educacionais** — Chamada, agendamento de orientações e entrevistas, revisão de documentos, cobrança de impressões, avisos e materiais para download.
- **Tarefas por aula** — Defina anexos, prazo e avaliação opcional. Os alunos enviam texto, fotos, PDF ou áudio. Atribua notas, comente, devolva fotos anotadas ou peça reenvio. Todas as versões ficam salvas. Há lembretes manuais e automáticos antes do prazo e uma fila de correção para tarefas, questões abertas e documentos.
- **Conteúdo dos cursos** — Gere unidades a partir das aulas e organize arquivos, links de vídeo, textos, testes e tarefas para antes, durante e depois da aula. Agende publicações, copie para outras turmas, confira acessos e transfira notas das tarefas. Os alunos acessam “Meus cursos”.
- **Alertas e acompanhamento** — O professor responsável pode confirmar a leitura dos alertas configuráveis de faltas seguidas, atrasos nas entregas e baixa frequência. Faltas justificadas, aulas sem chamada e dispensas não contam. Veja frequência, tarefas e desempenho em testes de 30 ou 90 dias, tópicos difíceis, saldo VIP e próximos passos da orientação.
- **Registro de presença** — Projete uma senha que muda a cada 30 segundos e um QR code. Ao digitar ou escanear, o aluno registra a presença. O sistema sinaliza dispositivos repetidos, permite restringir o acesso à rede escolar e registra alterações.
- **Banco de questões e testes** — Escolha simples ou múltipla, verdadeiro ou falso, ordenação, lacunas e questões abertas corrigidas pelo professor, com textos e áudios compartilhados. Importe do Excel ou do JSON da ferramenta de vocabulário EJU, fixe ou sorteie questões, limite reproduções e atribua por turma ou aluno. Inclui caderno de erros, prática livre, testes públicos com cadastro opcional de contatos, correção automática, exportação para Excel e transferência de notas. A análise mostra dificuldade, discriminação, distribuição das alternativas e confiabilidade KR-20, sinalizando gabaritos suspeitos e distratores muito atraentes.
- **Remuneração docente** — A confirmação da aula gera uma solicitação por hora, aula ou número de alunos, com valor fixo ou multiplicador da hora individual. Some adicionais de fim de semana, feriado e noite pela duração prevista ou registrada no ponto. Alterações e cancelamentos geram recálculos ou ajustes com aprovação em lote por filtro. Transporte por dia.
- **Permissões** — Por cargo, limite o acesso aos próprios dados, à unidade ou a todos os dados. Adicione unidades por conta. Por padrão, a secretaria agenda aulas em grupo. Consulta, lançamento, publicação e gestão de notas são separados. Cada revisor tem seu escopo de folha. Há um administrador somente para leitura em auditorias e demonstrações.
- **Horário do aluno** — A agenda semanal ou mensal mostra aulas coletivas e individuais, sala, professor, frequência e registros. O aluno confirma as horas individuais concluídas na própria agenda.
- **Dois portais** — Acessos separados para funcionários e alunos, adaptados ao celular e disponíveis em oito idiomas.
- **Implantação** — Imagem Docker, script de instalação e assistente no navegador para SQLite, MySQL, MariaDB ou PostgreSQL. O SMTP envia avisos e permite recuperar senhas.
- **Da captação à renovação** — O painel de admissões organiza os interessados por etapa. Use o calendário para programar retornos, agendar aulas experimentais e registrar opiniões. Após a matrícula, acompanhe o saldo de horas individuais, as renovações, as parcelas e os pagamentos em atraso.
- **Aulas e reposição** — Os professores organizam materiais, tarefas e testes por unidade e programam avisos para a turma. Quem faltou recebe um conjunto de conteúdos publicados, tarefas e links de gravações. Concluir a reposição não altera a chamada.
- **Prática com retorno imediato** — O aluno confere cada questão objetiva e vê a explicação. Após a conferência, a resposta fica bloqueada. A prática não entra no cálculo da nota. Nas avaliações, ajuste o tempo e as tentativas por aluno e analise a dificuldade, o poder de discriminação e a distribuição das respostas.
- **Diário de notas e relatórios bilíngues** — Defina pesos por categoria para testes, tarefas, provas, frequência e notas manuais. Ajustes exigem justificativa. Publique relatórios de aprendizagem do período escolhido em um ou dois idiomas para os alunos.
- **Gestão por período letivo** — Configure períodos, tempos de aula, grade horária e planos de ensino. Faça a matrícula por ordem de chegada ou sorteio, com lista de espera. Após a secretaria confirmar as notas dos professores, confira a média (GPA) e os créditos de conclusão e emita históricos em chinês, japonês ou inglês.
- **Solicitações** — Formulários personalizados, anexos, aprovação em uma ou duas etapas, devolução para ajustes e download do resultado. Funciona sem a gestão por período letivo.
- **Ingresso em instituições japonesas** — Organize as opções por instituição e processo seletivo, confira documentos e prazos e registre comentários sobre provas e entrevistas. Conte separadamente os candidatos aprovados e as aprovações. Cada aluno pode apenas consultar o próprio andamento.
- **Importação em lote** — Importe do Excel contatos, dados básicos dos alunos e rascunhos de notas do período.
- **Gestão de residência em escolas de japonês** — Na “Lista de residências”, confira a situação migratória, a validade da autorização de residência e a permissão para atividades adicionais. Receba lembretes em etapas, calcule a frequência por hora-aula, acompanhe casos de baixa frequência persistente e exporte três planilhas Excel em japonês e chinês.
- **Faturas e recibos** — Emita faturas em lote por pedido, parcela ou turma e um recibo para cada pagamento. Imprima em japonês, chinês ou inglês e configure o destinatário, o carimbo, os dados bancários e a exibição do imposto. Os alunos recebem lembretes automáticos antes do vencimento de cada parcela e novamente em caso de atraso.
- **Horas de trabalho parcial** — Os alunos registram os turnos de todos os empregos. Os professores recebem um alerta se a soma das horas ultrapassar 28 horas em qualquer período de 7 dias consecutivos ou 8 horas por dia nas férias prolongadas, ou se o aluno não tiver autorização válida para trabalhar.
- **Notificações do LINE** — Ao vincular a conta do LINE, funcionários e alunos passam a receber as notificações internas também pelo LINE. No caso de notas, mensalidades e outros assuntos sensíveis, a mensagem mostra apenas a categoria e o link de acesso.
- **Conferência da carga horária** — Consulte o total de horas-aula de cada turma por ano letivo, semana ou mês. Para identificar com antecedência se faltam aulas na grade, compare os totais com os requisitos das escolas credenciadas de língua japonesa: 760 horas-aula e 35 semanas letivas por ano.
- **Boletim para responsáveis** — Cadastre até três responsáveis por aluno. Envie por e-mail links temporários de leitura, sem criar contas. O boletim mensal e a página respeitam as configurações de privacidade. A escola decide se menores podem desativar o compartilhamento.

## Telas

| Reserva de salas | Semana |
|---|---|
| ![Reserva de salas](docs/screenshots/en/schedule-board.png) | ![Semana](docs/screenshots/en/schedule-week.png) |

| Lançamento de notas | Estatísticas |
|---|---|
| ![Lançamento de notas](docs/screenshots/en/grades-entry.png) | ![Estatísticas](docs/screenshots/en/grades-stats.png) |

| Evolução das notas | Exames e certificados |
|---|---|
| ![Evolução das notas](docs/screenshots/en/student-grades.png) | ![Exames e certificados](docs/screenshots/en/student-form.png) |

| Modelos por segmento | Tipos de exame |
|---|---|
| ![Modelos por segmento](docs/screenshots/en/settings-presets.png) | ![Tipos de exame](docs/screenshots/en/settings-exams.png) |

| Contatos | Relatórios de CRM |
|---|---|
| ![Contatos](docs/screenshots/en/crm-customers.png) | ![Relatórios de CRM](docs/screenshots/en/crm-stats.png) |

| Ficha do aluno | Pedidos |
|---|---|
| ![Ficha do aluno](docs/screenshots/en/student-detail.png) | ![Pedidos](docs/screenshots/en/orders.png) |

| Meus horários | Início do aluno |
|---|---|
| ![Meus horários](docs/screenshots/en/portal-timetable.png) | ![Início do aluno](docs/screenshots/en/portal-home.png) |

| Grade horária | Busca global |
|---|---|
| ![Grade horária](docs/screenshots/en/timetable.png) | ![Busca global](docs/screenshots/en/global-search.png) |

| Moeda | Unidades gerenciadas |
|---|---|
| ![Moeda](docs/screenshots/en/rules-currency.png) | ![Unidades gerenciadas](docs/screenshots/en/user-managed-campuses.png) |

| Interface em inglês | Interface em japonês |
|---|---|
| ![Interface em inglês](docs/screenshots/en-grades-stats.png) | ![Interface em japonês](docs/screenshots/ja-settings-presets.png) |

<p align="center">
  <img src="docs/screenshots/en/mobile-portal-timetable.png" alt="Horários no celular" width="260" />
  <img src="docs/screenshots/en/mobile-portal-grades.png" alt="Notas no celular" width="260" />
  <img src="docs/screenshots/en/mobile-board.png" alt="Salas no celular" width="260" />
</p>

| Teste | Regras de remuneração |
|---|---|
| ![Teste](docs/screenshots/en/quiz-player.png) | ![Regras de remuneração](docs/screenshots/en/wage-rules.png) |

| Entregas | Correção |
|---|---|
| ![Entregas](docs/screenshots/en/hw-detail.png) | ![Correção](docs/screenshots/en/hw-grade.png) |

| Conteúdo do curso | Meus cursos |
|---|---|
| ![Conteúdo do curso](docs/screenshots/en/course-space.png) | ![Meus cursos](docs/screenshots/en/portal-course.png) |

| Alertas de alunos | Registro de presença |
|---|---|
| ![Alertas de alunos](docs/screenshots/en/alerts.png) | ![Registro de presença](docs/screenshots/en/checkin-dialog.png) |

## Visão geral

| Módulo | Recursos |
|---|---|
| Central de informações | Avisos e arquivos recentes, tarefas por cargo, aulas e orientações do dia, relatórios diários individuais e da equipe |
| CRM | Contatos próprios, compartilhados e gerais, acompanhamento, canais, parceiros, relatórios e classificação |
| Alunos | Matrícula, alunos próprios e todos, fichas, exames, certificados, aprovações, notas, pedidos, pagamentos, reembolsos, cursos e pacotes |
| Secretaria | Reserva de salas, horários, calendário mensal, aulas recorrentes, aulas individuais e coletivas, salas |
| Área do professor | Avisos, horário, alunos sob orientação, registros, downloads e solicitações de remuneração |
| Serviços educacionais | Chamada, agendamento e registro de orientações e entrevistas, revisão, impressão, avisos e materiais |
| Tarefas | Por aula ou turma, lista de entregas, correção, reenvio, lembretes de prazo, fila e transferência de notas |
| Conteúdo | Unidades antes, durante e depois da aula, geração, publicação agendada ou em lote, acessos, lembretes e cópia entre turmas |
| Alertas e presença | Faltas consecutivas, atrasos, baixa frequência, confirmação, panorama do aluno, projeção de senha e QR, dispositivos repetidos, restrição por IP e histórico |
| Ajustes de testes | Prorrogação individual de prazo, mais tentativas e tempo extra |
| Aprendizagem | Correção por questão, reposição, avisos agendados por turma e relatórios em um ou dois idiomas |
| Diário de notas | Pesos para testes, tarefas, provas, frequência e notas manuais, dispensas, histórico de ajustes e publicação |
| Períodos e matrículas (desativados por padrão) | Tempos de aula, catálogo, horários, inscrição, fila de espera, sorteio, notas, GPA, requisitos de conclusão e históricos em chinês, japonês ou inglês |
| Solicitações | Formulários personalizados, anexos, aprovação em uma ou duas etapas, devolução para ajustes e download do resultado. Funciona sem a gestão por período letivo. |
| Pesquisas e avaliação das aulas | Respostas anônimas ou identificadas, avaliações por turma, lembretes, resumos e cadastro no CRM com consentimento em pesquisas públicas |
| Operações | Etapas de captação, calendário de retornos, reservas e avaliações de aulas experimentais, saldo VIP, renovações, parcelas, atrasos e totais por moeda |
| Ingresso no Japão | Instituições, processos seletivos, preferências, documentos, calendário, provas, entrevistas, aprovados e aprovações; alunos só consultam |
| Importação em lote | Contatos, dados básicos dos alunos e rascunhos de notas do período via Excel |
| Gestão de residência (desativada por padrão) | Histórico, vencimentos, frequência por unidade, aulas sem chamada à parte, orientações e três relatórios Excel em chinês e japonês |
| Faturas e recibos (desativados por padrão) | Emissão de faturas em lote, recibos, reemissão e invalidação, registro de documentos, impressão em japonês, chinês ou inglês, lembretes de vencimento das parcelas e consulta no portal do aluno |
| Horas de trabalho parcial e carga horária | Registro de turnos, alertas ao ultrapassar 28 horas ou o limite diário nas férias prolongadas, declaração mensal, exportação para Excel e conferência das horas-aula por turma |
| Notificações do LINE (desativadas por padrão) | Vinculação da conta pessoal do LINE, envio por categoria, acompanhamento do uso mensal, do limite e dos erros, envio de teste |
| Boletim para responsáveis (desativado por padrão) | Contatos, links temporários de leitura por e-mail, boletim mensal, privacidade e regras para menores |
| Recursos humanos | Revisão de remunerações, resumos individuais, exportação para Excel e escopo de aprovação |
| Configurações | Nome, logo, tela de acesso, cores, regras, listas, modelos, exames, notas, cadastros, e-mail, identificadores, cargos, unidades, disciplinas e registros |
| Portal do aluno | Início, agenda semanal ou mensal de turmas e aulas individuais, cursos, tarefas, presença, testes, notas, horas, agendamentos, revisão, impressão, avisos e downloads |

Menus e ações dependem das permissões. Regras e limites — Guias em chinês: [Recursos](docs/功能介绍.md)

## Modelos por segmento

| Modelo | Exames e certificados | Modelos de notas | Cadastro |
|---|---|---|---|
| Preparatório no Japão (padrão) | JLPT, EJU (3 edições, 8 disciplinas), TOEFL, TOEIC, IELTS | Simulados EJU de humanas e ciências, JLPT e teste por disciplina | Ficha completa de ingresso |
| Escola de japonês | JLPT por seção, EJU, J.TEST, NAT-TEST, BJT, JFT-Basic | Provas parciais e finais de 6 disciplinas, teste de nivelamento, simulados de JLPT e EJU, teste por disciplina | Inclui o nível da turma e os resultados de ingresso em cursos ou de colocação profissional. Recomenda-se ativar a gestão de ingresso e de residência, o controle de horas de trabalho em tempo parcial e a emissão de faturas |
| Universidade / escola profissionalizante | JLPT, EJU, TOEIC | Avaliação contínua e prova final, teoria e prática, teste por disciplina | “Tipo de matrícula” substitui “Área de estudos”; a ficha passa a incluir a trajetória após a conclusão. Recomenda-se ativar a gestão por período letivo, a gestão de residência e a emissão de faturas |
| Centro de reforço escolar (Japão) | Exames de admissão ao fundamental II e ao ensino médio, Common Test for University Admissions, EIKEN, Kanji Kentei, Suken | Fundamental I: 4 disciplinas; fundamental II: 5 disciplinas; simulado do ensino médio e teste por disciplina | Usa as séries do sistema japonês e oculta o visto e a data de chegada ao Japão. Recomenda-se ativar o boletim para os responsáveis e a emissão de faturas |
| Reforço escolar na China | Zhongkao, Gaokao (chinês, matemática, língua estrangeira, física, química, biologia, política, história e geografia), Cambridge English e olimpíadas | Anos iniciais: chinês, matemática e inglês; anos finais: 5 disciplinas; ensino médio: ciências ou humanas; teste por disciplina | Série e escola atual substituem escolaridade e escola de idiomas; visto e chegada ao Japão ficam ocultos |
| Idiomas | IELTS (média), TOEFL (escala de 120 pontos e escala de 1 a 6 a partir de 2026), TOEIC, CET-4/6, JLPT por seção | Simulados de IELTS, TOEFL, TOEIC e JLPT, teste por disciplina | “Nome em inglês” substitui o nome romanizado; a ficha passa a incluir a trilha do curso e o objetivo de estudo |
| Estudos na Europa e na América do Norte | SAT, ACT, IB, A-Level, AP, GRE, GMAT, IELTS, TOEFL, Duolingo English Test, PTE Academic | Simulados de SAT, IELTS e TOEFL, teste por disciplina | “Nome em inglês” substitui o nome romanizado; os tipos de documento são adaptados às candidaturas no exterior. Recomenda-se ativar a emissão de faturas |
| Escola de artes e música | Prova prática de artes visuais, prova prática de música, exame unificado de ingresso em artes visuais, exame de nível musical, concursos e exposições | Prática artística, prática musical, avaliação de portfólio e teste por disciplina | Inclui a trilha do curso e oculta o visto e a data de chegada ao Japão. Recomenda-se ativar a emissão de faturas |
| Formação e certificação profissional | Nissho Bookkeeping, IT Passport, Fundamental Information Technology Engineer Examination, Specified Skilled Worker (SSW) Skills Test, JFT-Basic, JLPT, TOEIC | Teoria e prática, simulados de Nissho Bookkeeping (Grade 2 e Grade 3) e teste por disciplina | Inclui a trilha do curso e o objetivo de estudo. Recomenda-se ativar a emissão de faturas |
| Geral simplificado | Certificados e níveis | Teoria e prática, teste por disciplina | Campos básicos |

A importação não exclui dados. Os tipos de exame com notas registradas mantêm as configurações anteriores e só ficam ocultos se não constarem no novo modelo. As opções anteriores das listas suspensas são mantidas, mas ficam ocultas. Apenas as novas disciplinas são acrescentadas à lista de disciplinas ministradas.

## Idiomas

Chinês simplificado (`zh-CN`) · Inglês (`en`) · Japonês (`ja`) · Francês (`fr`) · Espanhol (`es`) · Russo (`ru`) · Português do Brasil (`pt`) · Alemão (`de`)

O navegador lembra o idioma escolhido no seletor. Exames, disciplinas e opções dos modelos são traduzidos, mas rótulos próprios, nomes e avisos não.

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Ambiente | Node.js 22+ · npm workspaces · TypeScript |
| Servidor `server/` | Fastify 5 · Prisma 7 (esquema em vários arquivos e adaptadores de drivers) · Zod 4 · JWT · bcrypt · Nodemailer |
| Banco de dados | SQLite · MySQL / MariaDB · PostgreSQL |
| Interface `web/` | Vue 3 · Vite 8 · Element Plus · Pinia · Vue Router · vue-i18n 11 |
| Exportação | ExcelJS |

## Início rápido

### Implantação com Docker em um comando (recomendada)

```bash
git clone https://github.com/MRTangwin8/XueHang.git
```

```bash
cd XueHang && ./deploy.sh
```

Por padrão, o serviço escuta apenas na porta local 8080. Configure um proxy reverso HTTPS com Nginx ou IIS. Abra o site, informe o código exibido no terminal, selecione o banco e o modelo e crie um administrador. O padrão é SQLite. Também é possível conectar um servidor MySQL, MariaDB ou PostgreSQL existente. Os arquivos persistentes ficam em `./data`.

O script cria a imagem, inicia o serviço e exibe o código. Para um teste rápido — `DIRECT=1 ./deploy.sh` → `http://server-ip:8080`.

Faça backup separado dos bancos externos. Proxy, atualizações, backups, demonstração somente para leitura e instalação sem Docker — Guias em chinês: [Implantação](docs/部署指南.md)

### Execução a partir do código-fonte

```bash
npm install
npm run dev:server
```

```bash
npm run dev:web
```

Recomendamos Node.js 24. Na raiz do repositório, inicie o servidor e a interface em terminais separados. Sem `DATABASE_URL`, abra `http://localhost:5173/` e use o código do terminal ou de `server/.install-token`. Os alunos acessam `/portal`. Antes de publicar em produção, execute `cd web && npm run build`.

O assistente configura banco, site, unidade, modelo e administrador e ativa a aplicação no mesmo processo. Use um proxy reverso em produção. Guias em chinês: [Implantação](docs/部署指南.md)

### Desenvolvimento local e demonstração

Para uma demonstração local isolada, copie `server/.env.example` para `server/.env`, mantenha a URL do SQLite de desenvolvimento e defina um `JWT_SECRET` aleatório.

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Inicialize o banco de demonstração na raiz do repositório:

```bash
npm run db:generate -w server
cd server && npx prisma db push && npm run db:seed && cd ..
```

Inicie os serviços em dois terminais:

```bash
npm run dev:server
```

```bash
npm run dev:web
```

Funcionários: `http://localhost:5173/` · Alunos: `http://localhost:5173/portal`

### Contas de demonstração

| Perfil | Conta | Senha |
|---|---|---|
| Superadministrador | `admin` | `admin123` |
| Secretaria acadêmica | `jw01` | `123456` |
| Vendas | `sales01` | `123456` |
| Professor | `t01`–`t04` | `123456` |
| Administrativo | `sw01` | `123456` |
| Administrador somente para leitura (demo) | `demo` | `demo123456` |
| Portal do aluno | `S2026001`–`S2026006` | `123456` |

Essas contas existem apenas no banco de demonstração local criado com `npm run db:seed`. Ao importar os dados de exemplo pelo assistente, as contas são bloqueadas automaticamente. Um administrador deve desbloqueá-las e redefinir as senhas.

## Documentação

Guias em chinês:

| Documento | Conteúdo |
|---|---|
| [Recursos](docs/功能介绍.md) | Recursos, regras e limites |
| [Guia de uso](docs/使用指南.md) | Rotinas de administração, secretaria acadêmica, vendas, professores, equipe administrativa e alunos |
| [Implantação](docs/部署指南.md) | Instalação, bancos, compilação, proxy, backups e publicação |
| [Notas de atualização](docs/升级说明.md) | Cuidados por versão, verificações após a atualização, reversão e reaproveitamento de um banco existente |
| [Segurança](docs/安全说明.md) | Proteções, problemas conhecidos e verificações antes da publicação |
| [Licenças de terceiros](docs/第三方许可.md) | Auditoria de licenças das dependências |
| [Convenções de desenvolvimento](docs/开发约定.md) · [Localização](docs/i18n约定.md) | Diretórios, API e tradução |

## Segurança e backups

O sistema usa hash de senhas, limita tentativas de login malsucedidas, verifica JWT e permissões da API, valida tipos e assinaturas dos arquivos, exige login para acessá-los e registra as operações. Use HTTPS e um `JWT_SECRET` aleatório forte, desative contas de demonstração e faça backup do banco e dos arquivos enviados. Configure SMTP para avisos, links e redefinição de senha. Os links dos responsáveis também exigem o endereço público do site (`siteUrl`). Antes da publicação — Guias em chinês: [Segurança](docs/安全说明.md)

## Licença

[Apache License 2.0](LICENSE) · Direitos autorais e avisos de terceiros: [NOTICE](NOTICE)

## Comentários e suporte

- Sugestões e relatos de erros: [GitHub Issues](https://github.com/MRTangwin8/XueHang/issues)
- Ajuda com a implantação: [mrtangwin8@gmail.com](mailto:mrtangwin8@gmail.com)
