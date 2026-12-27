[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · [Español](README.es.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

# XueHang · Plataforma de gestão educacional

Importe a lista do Excel mantendo os números de matrícula. Os professores fazem a chamada pelo celular e, no fim do mês, a secretaria só precisa conferir as pendências e os casos especiais. Se um aluno mudar para a turma B em junho, o relatório de maio já confirmado continuará mostrando a frequência dele em cada aula da turma A.

O XueHang v1.8.0 reúne um CRM de captação de alunos e um sistema de gestão acadêmica para escolas de japonês, cursinhos de preparação para o ensino superior, universidades e escolas profissionalizantes. Do primeiro contato ao pagamento, passando pela matrícula e pelas aulas, consultores, secretaria e professores trabalham com o mesmo cadastro do aluno.

**Código aberto, com hospedagem pela instituição** · **Interface em 8 idiomas** · **No celular e no computador**

A instituição não paga licença de software para uso próprio. Ela providencia o servidor e cuida da manutenção de rotina. Os dados ficam no ambiente que ela configurou. Se importar os dados de demonstração na instalação, você já pode consultar horários e documentos de cobrança no primeiro acesso. Para começar a usar o sistema com dados reais, importe as [listas de alunos da instituição](docs/快速上手.en.md#existing-student-rosters) em lotes pelo Excel. Os nomes de pessoas e turmas nas capturas de tela vêm dos dados de demonstração em chinês.

[Experimentar o XueHang](#experimentar-o-xuehang) · [Guia de primeiros passos por função (em inglês)](docs/快速上手.en.md)

![A Central de informações reúne pedidos em atraso, alertas sobre alunos, notas para aprovação e solicitações de pagamento dos professores](docs/screenshots/en/start-office.png)

## Situações do dia a dia

**“Já conversamos sobre isso na semana passada.” O consultor ainda está procurando a conversa no WeChat e no Excel.** Em “Meus clientes”, clique no nome para consultar o histórico de contatos e a data do próximo retorno. Se a pessoa decidir se matricular, clique em “Matricular aluno”. O formulário já vem preenchido com os dados disponíveis.

**A aula da próxima quarta-feira mudou de sala.** Em “Semana”, clique na aula e selecione “Alterar aula”. Se a aula for recorrente, escolha “Somente esta aula” e troque a sala. Se a instituição tiver ativado “Avisos de alteração de horário”, marque “Avisar alunos e professores” antes de salvar. Quem participa da aula receberá uma notificação no sistema.

![Grade semanal com aulas em grupo e individuais por horário e filtros por professor, turma e sala](docs/screenshots/en/start-week.png)

**Um aluno trabalha em duas lojas. Em cada uma, fica dentro do limite de horas.** Em “Horas de trabalho parcial”, confira a 資格外活動許可, autorização que permite ao aluno estrangeiro trabalhar dentro dos limites estabelecidos, e veja a soma das horas que ele declarou em todos os empregos. Para quem reside no Japão com o status de aluno (留学), o sistema verifica por padrão se, durante o período letivo, o total passa de 28 horas em qualquer intervalo de 7 dias consecutivos. Ao cadastrar em “Férias prolongadas” os recessos prolongados previstos no regimento da instituição, o sistema também verifica as horas por dia nesses períodos.

**O prazo de entrega está chegando e ainda não se sabe quais documentos faltam para cada candidato.** Antes de solicitar o Certificado de Elegibilidade para residência no Japão (COE), abra “Candidatos” e filtre os pedidos de admissão (出願) pelo período de ingresso. Os documentos com status “Pendente” aparecem separados dos que estão marcados como “Corrigir”. Clique no nome para conferir cada item. A instituição precisa entregar a documentação à imigração e depois registrar o andamento no XueHang. O sistema não faz o pedido em nome da instituição.

**Todo fim de mês é preciso recontar as horas de cada professor.** Com a opção “Criar solicitações de pagamento automaticamente após as aulas” ativada, a confirmação da aula gera uma solicitação para o professor conforme as regras de remuneração. Se o professor já tiver feito a solicitação manualmente, o sistema não gera outra. Se houver alteração nas horas já aprovadas, a diferença segue para análise em separado.

## A rotina de cada função

Abra a seção da sua função para ver as telas de demonstração. Para acompanhar o passo a passo, consulte o [guia de primeiros passos (em inglês)](docs/快速上手.en.md).

<details>
<summary>Consultor comercial · Para quem ligar primeiro? Quem convidar para uma aula experimental?</summary>

Em “Clientes → Painel de admissões”, comece pelos retornos em atraso, destacados em vermelho.<br>
Se o aluno ainda estiver em dúvida, clique em “Agendar aula experimental”. Depois da aula experimental, clique em “Registrar resultado da aula”.<br>
Após a matrícula, você pode acessar o cadastro do aluno pela ficha do cliente.

![Painel de admissões com etapa, responsável comercial, próximo retorno e opções para a aula experimental](docs/screenshots/en/start-pipeline.png)

</details>

<details>
<summary>Secretaria acadêmica · Incluir os novos alunos nas turmas e preparar a grade da próxima semana</summary>

Em “Gestão de aulas em grupo”, clique em “Aluno” e confira se os novos alunos estão na lista.<br>
Em “Horário”, selecione “Por sala”. Confira a capacidade e a disponibilidade das salas e clique em um horário livre para agendar a aula.<br>
Depois de uma mudança de última hora, volte a “Semana” e confira o horário e a sala.

![Horários livres e ocupados das salas no mesmo dia, com a capacidade de cada uma à esquerda](docs/screenshots/en/start-rooms.png)

</details>

<details>
<summary>Professor · Encontrar a aula no celular antes de entrar na sala</summary>

Em “Minhas aulas de hoje”, toque em “Ver aula”. Se for uma aula em grupo, você já pode fazer a chamada.<br>
Depois da aula, preencha o registro e, se tiver permissão, toque em “Confirmar aula realizada”.<br>
Para continuar as correções, volte à página inicial e abra “Tarefas para corrigir”.

<img src="docs/screenshots/en/start-teacher.png" alt="Tela inicial do professor no celular com a próxima aula, o número de alunos já chamados e as tarefas para corrigir" width="300">

</details>

<details>
<summary>Financeiro · A qual parcela corresponde esta transferência?</summary>

Em “Documentos de cobrança escolar → Registro de documentos”, procure o aviso de cobrança (請求書) que a instituição enviou ao aluno.<br>
No exemplo, a segunda parcela é de 9 000 CNY. Clique em “Registrar pagamento” para preencher o valor com o saldo em aberto dessa parcela. O pagamento é aplicado primeiro às parcelas anteriores em aberto, por ordem de vencimento.<br>
Confira o extrato bancário e clique em “Registrar pagamento e emitir recibo”. Verifique em nome de quem o recibo será emitido e clique em “Confirmar emissão”. Só então o sistema gera o recibo (領収書), que comprova o pagamento.

![Registro com um aviso de cobrança de 9 000 CNY referente à segunda parcela e documentos em ienes](docs/screenshots/en/start-ledger.png)

</details>

<details>
<summary>Admissão e residência · Cobrar a documentação pendente e acompanhar os vencimentos</summary>

Em “Processo de admissão”, escolha o período de ingresso e ative “Somente pendências” para ver com quem entrar em contato.<br>
Se um documento não atender aos requisitos, explique o que precisa ser corrigido. O candidato pode reenviá-lo pelo link de envio.<br>
Após a matrícula, consulte em “Status e prazos de residência” o status de residência do aluno no Japão, o prazo de validade e a frequência às aulas.

![Lista de candidatos com andamento da documentação, próxima etapa, próximo prazo e responsável](docs/screenshots/en/start-intake.png)

</details>

<details>
<summary>Secretaria universitária · A turma lotou. Em que posição o aluno está na lista de espera?</summary>

Abra “Gestão de matrículas” e confira “Matrículas / vagas” e o número de alunos na fila de espera.<br>
Clique em “Lista de matrículas” para localizar o aluno e consulte o “Histórico de matrículas” para verificar as alterações.<br>
No fim do semestre, as notas das disciplinas só aparecem em “Minhas notas” depois da confirmação.

![As duas vagas da disciplina de apresentação de projetos de pesquisa estão ocupadas e há uma pessoa na lista de espera](docs/screenshots/en/start-registration.png)

</details>

<details>
<summary>Direção · O que é preciso conferir hoje com os responsáveis de cada área?</summary>

Na “Central de informações”, clique em “Pedidos em atraso” para ver quais pagamentos ainda não entraram.<br>
Depois de consultar “Orientação sobre o status de residência”, abra “Horas de trabalho parcial” e verifique os alertas em aberto.<br>
Na imagem, um aluno declarou 30 horas em 7 dias consecutivos. Você pode pedir ao professor responsável que confira os turnos.

![Situação da autorização, máximo de horas em sete dias consecutivos e alertas em aberto](docs/screenshots/en/start-hours.png)

</details>

<details>
<summary>Secretaria｜A frequência deste mês já pode ser entregue à direção?</summary>

O topo mostra em quantas aulas ainda falta registrar presença. Complete-as primeiro.<br>
Os estudantes com menor frequência aparecem no início; abra uma linha para ver cada aula.<br>
Depois de confirmar o mês, registros posteriores e mudanças de turma não alteram mais os números. Para corrigir, informe o motivo e crie uma nova versão.

![Confirmação mensal com 122 estudantes, 4 aulas com presenças pendentes e as menores taxas primeiro (interface em inglês)](docs/screenshots/en/attendance-month.png)

</details>

<details>
<summary>Aluno · Em que sala é a aula e o que tenho que entregar depois?</summary>

Na tela inicial do celular, veja a sala, o professor e o horário da próxima aula.<br>
Quando o professor liberar o registro de presença, digite o código da aula ou leia o QR code. O horário do registro aparecerá na tela inicial.<br>
Toque em “Tarefas” na parte de baixo da tela para enviar um arquivo. Volte à mesma seção para ver a correção.

<img src="docs/screenshots/en/start-student.png" alt="Tela inicial do aluno com as aulas de hoje, as tarefas com prazo próximo e as pendências" width="300">

</details>

<details>
<summary>Pais e responsáveis · Acompanhar o desempenho do aluno sem usar a conta dele</summary>

Abra o link que a instituição enviou por e-mail. O acesso é temporário e permite apenas a consulta.<br>
Conforme as permissões de compartilhamento, você pode ver a frequência mensal, as notas publicadas e o resumo do relatório de aprendizagem.<br>
A imagem mostra as configurações do aluno. Desativar o compartilhamento da frequência ou das notas das provas também oculta o relatório inteiro.

<img src="docs/screenshots/en/start-sharing.png" alt="Configurações do aluno para compartilhar com os responsáveis a frequência, as notas das provas, o relatório de aprendizagem e os dados de residência" width="300">

</details>

## Qual modelo escolher para a sua instituição

Na instalação, escolha um dos 10 modelos e confira os “Recursos recomendados” de acordo com as necessidades da instituição. Depois, em “Configurações do sistema → Configurações de notas e cadastro”, você pode consultar os tipos de prova, os modelos de notas e os campos de cadastro predefinidos.

| Instituição | Modelo | Por onde começar |
|---|---|---|
| Escola de japonês | Escola de japonês | Candidaturas, residência, horas de trabalho e documentos de cobrança, conferência de chamadas incompletas, confirmação e correção da frequência mensal |
| Cursinho de preparação para o ensino superior | Cursinho preparatório para o Japão | Simulados do EJU, instituições de preferência, textos de candidatura, entrevistas e horas de aula VIP |
| Universidade ou escola profissionalizante | Universidade / escola profissionalizante | Gestão por semestre, residência e documentos de cobrança |

Outros modelos: Centro de reforço escolar (Japão), Centro de reforço escolar (China), Escola de idiomas, Estudos na Europa e na América do Norte, Escola de artes e música, Formação e certificação profissional e Centro de treinamento geral (simplificado).

Por padrão, ficam desativados o processo de admissão, a gestão de residência, o controle das horas de trabalho, a gestão acadêmica por semestre, os avisos de cobrança e recibos e o boletim para responsáveis. **O assistente de instalação já deixa marcados os recursos recomendados pelo modelo.** Você pode desmarcá-los. Os dados de demonstração ativam os seis recursos. Para mudar a seleção depois, acesse “Configurações do sistema → Regras de negócio”. Para controlar as horas de trabalho, ative primeiro a gestão de residência. Para gerenciar os modelos, abra “Configurações de notas e cadastro → Modelos por segmento”.

## Experimentar o XueHang

Peça a quem vai fazer a implantação que prepare o Git, o Docker e o Docker Compose e inicie o Docker. Execute os comandos abaixo em um terminal Bash. No Windows, você pode usar o Git Bash:

```bash
git clone https://github.com/MRTangwin8/XueHang.git
cd XueHang
./deploy.sh
```

1. Anote o código de instalação exibido no terminal. No mesmo computador, abra `http://localhost:8080`. Se esquecer o código, execute `./deploy.sh token`.
2. Digite o código e, quando o ambiente passar nas verificações, clique em “OK”. Para o teste, escolha SQLite e clique em “Testar conexão”. Quando a conexão for estabelecida, clique em “Próximo”. Se já houver tabelas, escolha um banco de dados vazio. Limpar as tabelas apaga os dados existentes.
3. Preencha “Site e campus”, selecione o modelo e confira os “Recursos recomendados”. Na etapa seguinte, crie a conta de administrador, marque “Importar dados de demonstração” e clique em “Iniciar instalação”. O banco de demonstração usa 4 campi predefinidos em vez do campus informado e já tem 10 professores e 20 alunos.
4. Entre com a conta de administrador que acabou de criar. Clique em “Ver horários” e consulte uma aula em grupo. Depois, abra “Gestão de alunos → Pedidos e pagamentos → Documentos de cobrança escolar → Registro de documentos” e pesquise a matrícula `S2026016` para localizar o aviso de cobrança de 9 000 CNY referente à segunda parcela.

**Experimente outra função.** O assistente substitui a conta de demonstração `admin` pela conta de administrador que você criou. As outras contas de demonstração continuam ativas e, por padrão, recebem senhas aleatórias. A opção “Manter as senhas públicas de demonstração” vem desmarcada e se destina apenas a sites públicos de demonstração. Se você marcá-la, as contas somente leitura também poderão testar o agendamento de aulas, e o sistema passará a repetir automaticamente a programação das aulas em grupo a cada semana.

| Acesso | Contas de demonstração | Como obter a senha |
|---|---|---|
| Página inicial da equipe | Secretaria acadêmica (教务) `jw01` a `jw02`, consultores comerciais (市场销售) `sales01` a `sales02` | No computador, abra “Configurações do sistema → Contas e funções → Contas de colaboradores”. Clique em “Mais → Redefinir senha” e defina uma nova senha. |
| Página inicial da equipe | Professores (教师) `t01` a `t10`, equipe administrativa (事务) `sw01`, administrador com acesso somente leitura (只读管理员) `demo` | Siga os mesmos passos. |
| Portal do aluno `/portal` | `S2026001` a `S2026020` | Na ficha do aluno, clique em “Mais → Redefinir senha do portal” e guarde a senha gerada. |

Por padrão, o serviço só aceita conexões do próprio computador. Se a página inicial não abrir, peça ao responsável pela implantação que execute `./deploy.sh logs` para consultar os registros de inicialização. Para testar pelo celular, configure um proxy reverso e HTTPS seguindo o [guia de implantação (em chinês)](docs/部署指南.md). Para uso em produção, faça outra instalação em um banco vazio, deixe desmarcada a importação de dados de demonstração e siga a [lista de verificação do primeiro dia (em inglês)](docs/快速上手.en.md#first-day-checklist).

## Recursos

| Área | O que você pode fazer no XueHang |
|---|---|
| Captação e matrícula | Identificar duplicidades, agendar retornos e aulas experimentais, transferir clientes entre consultores, gerenciar pacotes, parcelas e renovações |
| Gestão acadêmica e aulas | Organizar turmas, agendar aulas VIP, identificar conflitos de horário, fazer a chamada, gerenciar tarefas, testes e reposições |
| Orientação e admissão | Registrar preferências, revisar textos de candidatura, agendar entrevistas, solicitar correções de documentos e acompanhar o pedido de COE |
| Vida acadêmica e créditos | Gerenciar matrículas em disciplinas, listas de espera e sorteios, emitir históricos e certificados e conferir requisitos de conclusão |
| Financeiro e pessoal | Registrar recebimentos e reembolsos, emitir documentos de cobrança, definir regras de remuneração e analisar solicitações de pagamento |
| Comunicação com as famílias | Enviar notificações internas e lembretes por e-mail, preparar relatórios de aprendizagem e boletins para responsáveis |

A interface está disponível em chinês simplificado, japonês, inglês, francês, espanhol, russo, português do Brasil e alemão. O sistema não traduz automaticamente o texto dos avisos escritos pela instituição.

## Dados e segurança

A instituição hospeda o sistema. Os dados ficam no banco que ela configura, e os arquivos enviados ficam no servidor da instalação. As permissões são atribuídas por função. Cada pessoa pode ter acesso apenas aos próprios dados, aos do seu campus ou a todos. Para quem atua em vários campi, é possível especificar quais pode gerenciar. Os administradores podem consultar o “Registro de atividades”.

Se a instalação usa Docker, execute `./deploy.sh backup` fora do horário das aulas. O serviço fica indisponível por um breve período durante o backup. Copie para outro dispositivo o arquivo compactado gerado em `backups/`. Ele contém a configuração, os arquivos enviados e o banco SQLite local. Bancos externos MySQL, MariaDB ou PostgreSQL exigem backup separado.

O XueHang registra o andamento dos processos de imigração, mas **não se conecta ao sistema de envio de solicitações da imigração**. Os alertas de horas de trabalho se baseiam nos turnos registrados. A equipe confere os recebimentos e reembolsos antes de registrá-los. **O sistema não oferece pagamentos on-line nem reembolsos automáticos.** Os lembretes por e-mail exigem a configuração do SMTP. Antes de gerar links de envio de documentos ou de acesso dos responsáveis, salve o “Endereço do sistema” em “Configurações de e-mail (SMTP)”.

## Documentação

- Primeiros passos: [Guia de início (em inglês)](docs/快速上手.en.md) · [Guia de uso (em chinês)](docs/使用指南.md) · [Visão geral dos recursos (em chinês)](docs/功能介绍.md)
- Instalação e manutenção: [Implantação (em chinês)](docs/部署指南.md) · [Atualização (em chinês)](docs/升级说明.md) · [Segurança (em chinês)](docs/安全说明.md)
- Desenvolvimento: [Convenções de desenvolvimento (em chinês)](docs/开发约定.md) · [Convenções de i18n (em chinês)](docs/i18n约定.md) · [Licenças de terceiros (em chinês)](docs/第三方许可.md)

## Tecnologias e contribuições

| Componente | Tecnologias |
|---|---|
| Ambiente de execução | Node.js 22.x a partir da versão 22.12, ou versão 24 ou superior. Workspaces do npm e TypeScript |
| Servidor `server/` | Fastify 5, Prisma 7 (esquema em vários arquivos e adaptadores de drivers), Zod 4, JWT, bcrypt, Nodemailer |
| Banco de dados | SQLite (padrão), MySQL / MariaDB, PostgreSQL |
| Interface `web/` | Vue 3, Vite 8, Element Plus, Pinia, Vue Router, vue-i18n 11 |
| Exportação | ExcelJS |
| Permissões e verificações | 70 permissões, 41 scripts de verificação (`scripts/check-*.mts`) |

Na raiz do repositório, execute `npm install`. Abra dois terminais e execute `npm run dev:server` em um e `npm run dev:web` no outro. Se o banco de dados ainda não estiver configurado, abra `http://localhost:5173` e siga o assistente de instalação. O portal do aluno fica em `/portal`.

Você pode [relatar problemas e sugerir recursos](https://github.com/MRTangwin8/XueHang/issues). Ao relatar um problema, informe a versão, a função usada, os passos que seguiu e o resultado obtido.

Para ajuda com a implantação, escreva para [mrtangwin8@gmail.com](mailto:mrtangwin8@gmail.com).

## Licença

O XueHang é distribuído sob a [licença Apache 2.0](LICENSE). Consulte o arquivo [NOTICE](NOTICE) para ver os avisos de direitos autorais e as atribuições a terceiros.
