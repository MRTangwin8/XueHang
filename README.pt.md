[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · [Español](README.es.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

# XueHang · Plataforma de gestão educacional

O XueHang é um sistema de código aberto para captação de alunos e gestão acadêmica. Pode ser usado por centros de reforço escolar, escolas de idiomas, assessorias de estudos no exterior e cursinhos pré-vestibulares. Também atende a escolas de japonês, universidades e escolas profissionalizantes. Os consultores registram os contatos e as aulas experimentais. Na matrícula, podem converter o cadastro do cliente em cadastro de aluno. A secretaria acadêmica, os professores e a equipe financeira passam a consultar nesse cadastro as informações permitidas para cada função. A versão atual é a v1.8.3.

- **Sem custo de licença**: a instituição não paga licença de software para uso próprio.
- **Configuração por tipo de instituição**: na instalação, escolha um dos 10 modelos. Cada modelo já traz os tipos de prova, os modelos de notas e os campos de cadastro. Você pode alterar essas opções depois.
- **No celular e no computador**: a interface está disponível em 8 idiomas.
- **Mantenha os números de matrícula**: use “[Importar alunos matriculados](docs/快速上手.en.md#existing-student-rosters)” para trazer a lista do Excel sem alterar os números atuais (guia em inglês).

**[Abrir a demonstração on-line](https://xuehangcrm-test.amiya.fun/)**. Escolha um perfil, como aluno, professor ou secretaria acadêmica, e entre sem se cadastrar. Você recebe sua própria cópia dos dados e pode alterar o que quiser. Ela é apagada após 15 minutos sem uso ou, no máximo, em 2 horas. Os dados de demonstração estão em chinês, mas a interface está disponível em 8 idiomas. Não informe dados pessoais reais.

[Experimentar o XueHang](#experimentar-o-xuehang) · [Uso por tipo de instituição](#uso-por-tipo-de-instituição) · [Guia de primeiros passos por função (em inglês)](docs/快速上手.en.md)

![A Central de informações reúne pedidos em atraso, alertas sobre alunos, notas para aprovação e solicitações de pagamento dos professores](docs/screenshots/en/start-office.png)

## Com e sem um sistema de gestão

Muitas escolas usam grupos de mensagens, Excel e listas em papel. Veja o que muda nas mesmas tarefas:

| | Sem um sistema de gestão | Com o XueHang |
|---|---|---|
| **Acompanhar um contato** | As conversas ficam no aplicativo de mensagens de cada consultor. Quando outra pessoa assume, começa do zero. | Os contatos ficam registrados na ficha do cliente. Quem assume consegue consultar tudo. |
| **Alterar uma aula** | É preciso verificar se a sala e o professor estão livres, corrigir a grade no Excel e avisar cada pessoa. | O XueHang avisa se a sala, o professor ou um aluno já estiver ocupado. Ao salvar, a grade de todos é atualizada. Também é possível enviar uma notificação dentro do sistema. |
| **Horas de aulas individuais** | Cada aula é riscada à mão em uma tabela. Para saber o saldo, é preciso procurar nos registros. É fácil não perceber que as horas estão acabando. | As horas são reservadas no agendamento e descontadas quando a aula é confirmada. O aluno vê o saldo no celular. Uma lista mostra quem tem poucas horas. |
| **Frequência nas aulas em grupo** | A chamada é feita no papel e passada para o Excel no fim do mês. É difícil notar o que ficou faltando. | O professor faz a chamada pelo celular. A frequência é calculada automaticamente. As aulas com registros pendentes aparecem em uma lista. |
| **Receber tarefas** | As tarefas se perdem no grupo de mensagens. Para saber quem não entregou, é preciso rever a conversa. | Os alunos entregam as tarefas pelo celular, e o professor corrige tudo em um só lugar. É possível ver quem não entregou. Um lembrete é enviado antes do prazo. |
| **Perceber quem está ficando para trás** | Faltas seguidas e tarefas não entregues muitas vezes só são percebidas no fim do mês ou quando a família pergunta. | O professor responsável recebe um aviso quando o aluno falta várias vezes seguidas, deixa de entregar tarefas ou tem baixa frequência. |
| **Cobrar mensalidades** | É preciso comparar extratos e planilhas para descobrir quem não pagou e depois escrever a cada um. | Com as parcelas definidas, é possível ver quem deve, quanto e há quantos dias o pagamento está em atraso. Com as faturas e os recibos ativados e visíveis para os alunos, eles recebem um lembrete antes do vencimento. |
| **Calcular o pagamento dos professores** | No fim do mês, as aulas são contadas uma a uma. | Defina as regras de pagamento e ative a criação automática de solicitações. Cada aula confirmada gera uma, e no fim do mês basta revisar. |

![Grade semanal com aulas em grupo e individuais por horário e filtros por professor, turma e sala](docs/screenshots/en/start-week.png)

## Uso por tipo de instituição

Cada seção apresenta um dos modelos disponíveis na instalação. Consulte o que mais se aproxima da sua instituição.

### Centro de reforço escolar (China)

- O cadastro já inclui a série, a escola onde o aluno estuda, o responsável legal e o telefone dos pais. Você pode indicar o tipo de acompanhamento: reforço em todas as matérias, reforço em uma só, aprofundamento ou preparação para competições.
- Os professores lançam as notas das provas mensais, parciais e finais. O sistema calcula a média, o percentual de aprovação e a classificação. A instituição decide se os alunos podem ver a própria posição.
- As notas do Zhongkao e do Gaokao ficam no mesmo cadastro das notas escolares. Os resultados de cada prova são registrados por matéria.

### Centro de reforço escolar (Japão)

- O modelo inclui as provas de ingresso nos anos finais do ensino fundamental e no ensino médio, além do exame comum de ingresso nas universidades japonesas. Também é possível registrar os resultados do EIKEN, do Kanji Kentei e do Suken.
- Há modelos de notas para quatro matérias dos anos iniciais do ensino fundamental, cinco dos anos finais e simulados do ensino médio.
- Ative o “Boletim para responsáveis”, cadastre o e-mail dos pais e clique em “Enviar link”. Sem criar uma conta, eles poderão consultar os registros de frequência e os resultados publicados das provas internas compartilhados com eles.

### Escola de idiomas

- O modelo inclui IELTS, TOEFL, TOEIC, CET-4, CET-6 e JLPT. A escola também pode oferecer cursos de coreano, francês, alemão, espanhol e outros idiomas.
- O cadastro guarda todos os resultados, do teste de nivelamento aos simulados completos. Nos simulados do IELTS, o professor lança as notas de compreensão oral, conversação, leitura e escrita. O sistema calcula a média.
- Os professores podem criar questões e montar provas. Os alunos podem responder pelo celular. A correção das questões objetivas é automática.

### Estudos na Europa e na América do Norte

- O modelo inclui SAT, ACT, A-Level, IB, AP, GRE e GMAT. Também inclui exames de idiomas como IELTS e TOEFL.
- Os alunos enviam pela internet a redação pessoal e os textos complementares da candidatura. Os professores devolvem os textos revisados com comentários.
- É possível acompanhar em um só lugar as instituições de interesse, os documentos da candidatura e os prazos.

### Cursinho preparatório para o Japão

- Há modelos de simulados do EJU para humanas e exatas. Por padrão, você pode registrar por matéria os resultados de até três edições oficiais do EJU por aluno.
- O cadastro reúne as instituições de preferência, os prazos de inscrição e os resultados da seleção.
- Os professores podem revisar as cartas de motivação on-line. Os alunos podem agendar entrevistas simuladas pela internet.

### Escola de japonês

- A secretaria pode acompanhar por período de ingresso a documentação de admissão e o pedido do Certificado de Elegibilidade para residência no Japão (COE). A lista mostra quem precisa enviar documentos e quem precisa fazer correções.
- O sistema soma as horas de todos os empregos de meio período de cada aluno. Ele avisa quando o total passa do limite e quando o status de residência no Japão está perto de vencer.
- Depois que a secretaria confirma os percentuais de frequência do mês, os valores ficam fixos. Eles não mudam se o aluno trocar de turma.
- O sistema só registra o andamento dos processos. **Ele não envia pedidos às autoridades de imigração em nome da instituição.**

### Universidade / escola profissionalizante

- As vagas podem ser distribuídas por ordem de inscrição, por sorteio ou a critério da secretaria acadêmica. Nas disciplinas com vagas por ordem de inscrição, os alunos podem entrar na lista de espera quando a turma lota. Em caso de desistência, a vaga passa para a primeira pessoa da lista de espera que ainda atenda aos requisitos de matrícula.
- Quando a secretaria acadêmica confirma as notas das disciplinas, o sistema soma os créditos e calcula a média acumulada (GPA). Esses dados servem para emitir históricos escolares e verificar se o aluno cumpriu os requisitos de conclusão do curso.
- O sistema registra trancamentos, retornos aos estudos e cancelamentos de matrícula. Também permite emitir declarações de matrícula e certificados de conclusão.

### Escola de artes e música

- Você pode registrar provas práticas, exames de nível em música, competições e exposições.
- Os portfólios recebem notas separadas para criatividade, técnica, acabamento e expressão. Você pode alterar esses critérios.

### Formação e certificação profissional

- É possível registrar os resultados do Nissho Bookkeeping, do IT Passport, do Fundamental Information Technology Engineer Examination e das provas de habilidades para trabalhadores qualificados (SSW).
- Nas avaliações internas, a instituição pode dar notas separadas para teoria e prática.

Se nenhum modelo atender à sua instituição, escolha “Centro de treinamento geral (simplificado)”. Comece com poucos campos e acrescente outros conforme a necessidade. Todas as instituições podem usar os recursos descritos acima. Depois da instalação, você pode ativá-los em “Configurações do sistema”.

## Recursos

| Área | Recursos |
|---|---|
| Captação e matrícula | Identificação de clientes em duplicidade, lembretes de retorno, agendamento de aulas experimentais, transferência de clientes entre consultores, pacotes, parcelamentos e renovações |
| Horários e aulas | Aulas em grupo, agendamento de aulas individuais, verificação de conflitos de horário, chamada, tarefas, testes e envio de material de reposição aos alunos que faltaram |
| Orientação e provas | Instituições de preferência, revisão de textos de candidatura, agendamento de entrevistas, provas internas e resultados de exames externos |
| Secretaria de escolas de japonês | Documentos de admissão, acompanhamento do pedido de COE, prazo de residência, horas de trabalho em meio período e confirmação da frequência |
| Vida acadêmica e créditos | Matrícula em disciplinas, lista de espera, sorteios, históricos escolares, verificação dos requisitos de conclusão de curso e certificados |
| Financeiro e pessoal | Registro de recebimentos e reembolsos, avisos de cobrança e recibos, regras de remuneração e análise das solicitações de pagamento |
| Avisos e comunicação com as famílias | Notificações internas, lembretes por e-mail, relatórios de aprendizagem e boletins de frequência e notas para pais e responsáveis |

Para mais detalhes, consulte a [visão geral dos recursos (em chinês)](docs/功能介绍.md).

## Telas do sistema

Abra cada seção para ver as telas com dados de demonstração. Os nomes de pessoas e turmas nas capturas de tela vêm dos dados de demonstração em chinês.

<details>
<summary>Secretaria acadêmica: encontrar salas livres e agendar aulas</summary>

Veja os horários de ocupação de cada sala ao longo do dia. Clique em um horário livre para agendar uma aula.

![Horários livres e ocupados das salas no mesmo dia, com a capacidade de cada uma à esquerda](docs/screenshots/en/start-rooms.png)

</details>

<details>
<summary>Professores e alunos: usar o sistema pelo celular</summary>

Os professores podem consultar as aulas, fazer a chamada e corrigir tarefas. Os alunos podem consultar a sala, registrar presença e entregar tarefas.

<img src="docs/screenshots/en/start-teacher.png" alt="Tela inicial do professor no celular com a aula em andamento, o número de alunos com presença registrada na aula anterior e as tarefas para corrigir" width="300"> <img src="docs/screenshots/en/start-student.png" alt="Tela inicial do aluno com as aulas de hoje, as tarefas com prazo próximo e as pendências" width="300">

</details>

<details>
<summary>Secretaria universitária: consultar matrículas em disciplinas e listas de espera</summary>

Cada disciplina mostra o número de alunos matriculados, o total de vagas e o número de pessoas na lista de espera.

![Apresentação do projeto de pesquisa: dois alunos matriculados, duas vagas e uma pessoa na lista de espera](docs/screenshots/en/start-registration.png)

</details>

<details>
<summary>Secretaria de uma escola de japonês: acompanhar a documentação de admissão</summary>

A lista mostra a situação dos documentos de cada candidato, a próxima etapa e o prazo.

![Lista de candidatos com andamento da documentação, próxima etapa, próximo prazo e responsável](docs/screenshots/en/start-intake.png)

</details>

<details>
<summary>Secretaria de uma escola de japonês: confirmar a frequência do mês</summary>

No alto da página, você vê quantas aulas ainda estão com a chamada incompleta. Os alunos com menor frequência aparecem primeiro.

![Confirmação mensal com 122 estudantes, 4 aulas com presenças pendentes e as menores taxas primeiro (interface em inglês)](docs/screenshots/en/attendance-month.png)

</details>

<details>
<summary>Financeiro: registrar recebimentos e emitir recibos</summary>

Localize o aviso de cobrança do aluno. Confira o extrato bancário e registre o recebimento. Em seguida, você já pode emitir o recibo.

![Registro com um aviso de cobrança de 9 000 CNY referente à segunda parcela e documentos em ienes](docs/screenshots/en/start-ledger.png)

</details>

O [guia de primeiros passos (em inglês)](docs/快速上手.en.md) traz telas e instruções para as demais funções.

## Experimentar o XueHang

Se quiser só dar uma olhada, use a [demonstração on-line](https://xuehangcrm-test.amiya.fun/). Para instalar o XueHang no seu computador ou servidor, siga os passos abaixo.

Peça ajuda a alguém que saiba usar a linha de comando. Primeiro, instale o Git, o Docker e o Docker Compose. Inicie o Docker. Depois, execute os comandos abaixo em um terminal Bash. No Windows, você pode usar o Git Bash:

```bash
git clone https://github.com/MRTangwin8/XueHang.git
cd XueHang
./deploy.sh
```

1. No mesmo computador, abra `http://localhost:8080`. Digite o código de instalação que aparece no terminal.
2. Escolha SQLite como banco de dados. Clique em “Testar conexão” e depois em “Próximo”.
3. Preencha os dados do campus e escolha o modelo do seu segmento. Se você importar os dados de demonstração, o sistema usará 4 campi predefinidos no lugar do campus informado.
4. Crie uma conta de administrador. Marque “Importar dados de demonstração” e clique em “Iniciar instalação”.
5. Entre com a conta de administrador que acabou de criar.

Se o instalador avisar que já existem tabelas, escolha um banco de dados vazio. Não escolha a opção de limpar as tabelas. Os dados existentes serão apagados e não poderão ser recuperados.

**Experimente outras funções.** Os dados de demonstração incluem as contas abaixo com senhas aleatórias. Antes de entrar com essas contas, use a conta de administrador para redefinir as senhas.

| Onde entrar | Contas | Onde redefinir a senha |
|---|---|---|
| Página inicial da equipe | Secretaria acadêmica `jw01`, consultor comercial `sales01`, professor `t01`, equipe administrativa `sw01` | Em “Configurações do sistema → Contas e funções → Contas de colaboradores”, clique em “Mais → Redefinir senha”. |
| Portal do aluno `/portal` | `S2026001` a `S2026020` | Na ficha do aluno, clique em “Mais → Redefinir senha do portal”. |

Por padrão, só é possível acessar o sistema no computador em que ele foi instalado. Para acessar pelo celular ou por outro computador, siga o [guia de implantação (em chinês)](docs/部署指南.md). Para começar a trabalhar com dados reais, reinstale o sistema com um banco de dados vazio. Deixe desmarcada a opção de importar dados de demonstração. Depois, siga a [lista de verificação do primeiro dia (em inglês)](docs/快速上手.en.md#first-day-checklist).

## Dados e permissões

- **Onde ficam os dados**: os dados de gestão ficam no banco de dados da instituição. Os arquivos enviados ficam no servidor da instituição.
- **Quem pode ver os dados**: as permissões são atribuídas por função. Cada pessoa pode ter acesso apenas aos próprios dados, aos do seu campus ou a todos.
- **Quem fez cada alteração**: os administradores podem consultar o “Registro de atividades”.
- **Como fazer backup**: se a instalação usa Docker, execute `./deploy.sh backup` fora do horário das aulas. O serviço fica indisponível por alguns instantes durante o backup. Se usar um banco de dados externo MySQL, MariaDB ou PostgreSQL, faça o backup desse banco separadamente.

Antes de enviar e-mails, informe os dados do servidor de e-mail da instituição (SMTP) em “Configurações do sistema”.

## Documentação e ajuda

- Primeiros passos: [Guia de início (em inglês)](docs/快速上手.en.md) · [Guia de uso (em chinês)](docs/使用指南.md) · [Visão geral dos recursos (em chinês)](docs/功能介绍.md)
- Instalação e manutenção: [Implantação (em chinês)](docs/部署指南.md) · [Atualização (em chinês)](docs/升级说明.md) · [Segurança (em chinês)](docs/安全说明.md)
- Problemas ou sugestões: [registre uma ocorrência no GitHub](https://github.com/MRTangwin8/XueHang/issues). Informe a versão, a função usada, os passos que seguiu e o resultado que obteve.
- Ajuda com a implantação: escreva para [mrtangwin8@gmail.com](mailto:mrtangwin8@gmail.com).

## Tecnologias e execução local

| Componente | Tecnologias |
|---|---|
| Ambiente de execução | Node.js 24 (recomendado) ou uma versão da série 22 a partir da 22.12; npm workspaces, TypeScript |
| Servidor `server/` | Fastify 5, Prisma 7, Zod 4 |
| Interface `web/` | Vue 3, Vite 8, Element Plus, Pinia, vue-i18n 11 |
| Banco de dados | SQLite (padrão), MySQL / MariaDB, PostgreSQL |

Na raiz do repositório, execute `npm install`. Abra dois terminais e execute `npm run dev:server` em um e `npm run dev:web` no outro. Abra `http://localhost:5173` e siga o assistente de instalação.

Antes de enviar código, consulte as [convenções de desenvolvimento (em chinês)](docs/开发约定.md) e as [convenções de i18n (em chinês)](docs/i18n约定.md).

## Licença

O XueHang é um projeto de código aberto distribuído sob a [licença Apache 2.0](LICENSE). Consulte os avisos de direitos autorais em [NOTICE](NOTICE). Para os componentes de terceiros, consulte as [licenças de terceiros (em chinês)](docs/第三方许可.md).
