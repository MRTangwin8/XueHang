import type { TranslationLang } from './lang'

type Texts = [string, string, string, string, string, string, string]
export const messages: Record<string, Record<TranslationLang, string>> = Object.create(null)
const codes: TranslationLang[] = ['en', 'ja', 'fr', 'es', 'ru', 'pt', 'de']

function add(source: string, ...texts: Texts) {
  messages[source] = Object.fromEntries(codes.map((code, i) => [code, texts[i]])) as Record<TranslationLang, string>
}

add('体验站人数已满，请稍后再试', 'The demo is full. Try again later.', 'ただいま満員です。しばらくしてからお試しください。', 'La démo est complète. Réessayez plus tard.', 'La demo está llena. Inténtelo más tarde.', 'Все места заняты. Повторите попытку позже.', 'A demonstração está lotada. Tente mais tarde.', 'Alle Demoplätze sind belegt. Versuchen Sie es später erneut.')
add('本次体验已结束，请重新进入', 'Your demo session has ended. Please start again.', '体験が終了しました。もう一度お入りください。', 'Votre session est terminée. Veuillez recommencer.', 'Su sesión ha terminado. Vuelva a entrar.', 'Сеанс завершён. Войдите снова.', 'Sua sessão terminou. Entre novamente.', 'Ihre Sitzung ist beendet. Bitte starten Sie erneut.')
add('体验次数过多，请稍后再试', 'Too many demo sessions. Try again later.', '体験回数の上限に達しました。しばらくしてからお試しください。', 'Trop de sessions de démo. Réessayez plus tard.', 'Demasiadas sesiones de demo. Inténtelo más tarde.', 'Слишком много сеансов. Повторите попытку позже.', 'Muitas sessões de demonstração. Tente mais tarde.', 'Zu viele Demositzungen. Versuchen Sie es später erneut.')
add('体验环境暂时不可用，请稍后重试', 'The demo is temporarily unavailable. Try again later.', '現在、体験環境をご利用いただけません。しばらくしてからお試しください。', 'La démo est temporairement indisponible. Réessayez plus tard.', 'La demo no está disponible temporalmente. Inténtelo más tarde.', 'Демоверсия временно недоступна. Повторите попытку позже.', 'A demonstração está indisponível no momento. Tente mais tarde.', 'Die Demo ist vorübergehend nicht verfügbar. Versuchen Sie es später erneut.')
add('账号已停用或删除，请点击「恢复原状」', 'This account is disabled or deleted. Click “Start over”.', 'アカウントが無効または削除済みです。「初期状態に戻す」を押してください。', 'Ce compte est désactivé ou supprimé. Cliquez sur « Recommencer ».', 'La cuenta está desactivada o eliminada. Pulse «Empezar de nuevo».', 'Учётная запись отключена или удалена. Нажмите «Начать заново».', 'Conta desativada ou excluída. Clique em “Recomeçar”.', 'Das Konto wurde deaktiviert oder gelöscht. Klicken Sie auf „Neu starten“.')
add('体验站不发送邮件', 'The demo does not send email.', '体験サイトではメールを送信しません。', 'La démo n’envoie pas d’e-mails.', 'La demo no envía correos.', 'Демоверсия не отправляет письма.', 'A demonstração não envia e-mails.', 'Die Demo versendet keine E-Mails.')
add('体验站不连接 LINE', 'The demo does not connect to LINE.', '体験サイトでは LINE に接続しません。', 'La démo ne se connecte pas à LINE.', 'La demo no se conecta a LINE.', 'Демоверсия не подключается к LINE.', 'A demonstração não se conecta ao LINE.', 'Die Demo stellt keine Verbindung zu LINE her.')
add('体验站单个文件不能超过 5 MB', 'Each demo file is limited to 5 MB.', '体験サイトでは1ファイル5 MBまでです。', 'Chaque fichier est limité à 5 Mo.', 'El límite por archivo es de 5 MB.', 'Размер файла ограничен 5 МБ.', 'O limite por arquivo é de 5 MB.', 'Pro Datei sind höchstens 5 MB erlaubt.')
add('体验站累计上传不能超过 50 MB', 'Total demo uploads are limited to 50 MB.', '体験サイトのアップロードは合計50 MBまでです。', 'Le total des envois est limité à 50 Mo.', 'El límite total de subida es de 50 MB.', 'Общий объём загрузок ограничен 50 МБ.', 'O limite total de envios é de 50 MB.', 'Insgesamt können Sie höchstens 50 MB hochladen.')
add('体验站每次请求不能超过 10 MB', 'Each demo request is limited to 10 MB.', '体験サイトでは1回の送信は10 MBまでです。', 'Chaque requête est limitée à 10 Mo.', 'El límite por solicitud es de 10 MB.', 'Размер запроса ограничен 10 МБ.', 'O limite por solicitação é de 10 MB.', 'Pro Anfrage sind höchstens 10 MB erlaubt.')

add('Excel 行数超过导入上限', 'Too many rows to import from Excel.', 'Excelの行数が取込上限を超えています。', 'Le nombre de lignes Excel dépasse la limite d’importation.', 'El archivo de Excel supera el límite de filas de importación.', 'Превышен лимит строк для импорта из Excel.', 'O arquivo Excel excede o limite de linhas para importação.', 'Die Excel-Datei überschreitet die maximale Zeilenzahl für den Import.')
add('重新计算需要「工资规则」权限', 'Recalculating requires the “Pay rules” permission.', '再計算には「給与ルール」の権限が必要です。', 'Le recalcul nécessite l’autorisation « Règles de paie ».', 'Para recalcular necesitas el permiso «Reglas de pago».', 'Для пересчёта нужно право «Правила оплаты».', 'Para recalcular, é preciso ter a permissão “Regras de pagamento”.', 'Zum Neuberechnen benötigen Sie die Berechtigung „Vergütungsregeln“.')
add('这些课涉及审核范围以外的老师，请联系能审核全部员工的同事', 'These lessons involve teachers outside your review scope. Ask a colleague who can review all staff.', '審査範囲外の先生が関わる授業です。全職員を審査できる担当者にご相談ください。', 'Ces cours concernent des enseignants hors de votre périmètre. Adressez-vous à un collègue qui peut contrôler tout le personnel.', 'Estas clases afectan a docentes fuera de tu ámbito de revisión. Consulta a quien pueda revisar a todo el personal.', 'Эти занятия связаны с преподавателями вне вашей зоны проверки. Обратитесь к коллеге, который может проверять всех сотрудников.', 'Estas aulas envolvem professores fora do seu escopo de revisão. Fale com um colega que possa revisar todos.', 'An diesen Einheiten sind Lehrkräfte außerhalb Ihres Prüfbereichs beteiligt. Wenden Sie sich an jemanden, der alle Mitarbeitenden prüfen darf.')
add('记录已变化，请刷新后重试', 'Record changed. Refresh and try again.', '情報が変更されました。更新して再試行してください。', 'Données modifiées. Actualisez et réessayez.', 'Los datos cambiaron. Actualiza e inténtalo de nuevo.', 'Данные изменились. Обновите страницу.', 'Dados alterados. Atualize e tente novamente.', 'Daten geändert. Bitte aktualisieren und erneut versuchen.')
add('试听时间冲突', 'Trial times overlap', '体験授業の時間が重複しています', 'Les cours d’essai se chevauchent', 'Las clases de prueba se superponen', 'Пробные занятия совпадают по времени', 'As aulas experimentais se sobrepõem', 'Die Probestunden überschneiden sich')
add('分期日期不能重复，合计须等于订单应收', 'Use distinct dates and match the order total', '期日を重複させず、合計を請求額に合わせてください', 'Utilisez des dates distinctes et respectez le total de la commande', 'Usa fechas distintas y ajusta la suma al total del pedido', 'Даты должны различаться, а сумма совпадать со стоимостью заказа', 'Use datas distintas e confira o total do pedido', 'Verschiedene Termine wählen und die Auftragssumme einhalten')

add('以下成绩已被他人修改：{0}', 'Someone else changed these grades: {0}', '他の担当者が次の成績を変更しました：{0}', 'Notes modifiées par une autre personne : {0}', 'Otra persona modificó estas notas: {0}', 'Другой пользователь изменил оценки: {0}', 'Outra pessoa alterou estas notas: {0}', 'Diese Noten wurden von jemand anderem geändert: {0}')
add('缺考', 'Absence', '欠席', 'Absence', 'Ausencia', 'Неявка', 'Ausência', 'Abwesenheit')
add('评语', 'Comment', '講評', 'Commentaire', 'Comentario', 'Комментарий', 'Comentário', 'Kommentar')
add('总分', 'Total score', '総合点', 'Total', 'Puntuación total', 'Общий балл', 'Nota total', 'Gesamtpunktzahl')
add('该学生尚未核定考试资格，请先解锁并重新锁定', 'This student’s exam eligibility is pending. Unlock and lock it again.', 'この学生の受験資格は未判定です。ロックを解除し、再度ロックしてください。', 'Admissibilité non vérifiée. Déverrouillez puis reverrouillez.', 'Falta verificar la admisión al examen. Desbloquea y vuelve a bloquear.', 'Допуск студента к экзамену не определён. Снимите блокировку и установите её снова.', 'A elegibilidade do aluno está pendente. Desbloqueie e bloqueie novamente.', 'Prüfungszulassung noch ungeklärt. Bitte entsperren und erneut sperren.')

// 学期、科目与排课
add('学期制教务未开启', 'Term-based academic management is disabled', '学期制の教務管理は無効です', 'La gestion des semestres est désactivée', 'La gestión por semestres está desactivada', 'Управление семестрами отключено', 'A gestão por semestre está desativada', 'Die Semesterverwaltung ist deaktiviert')
add('学期科目的名单请在「选课管理」里调整', 'Edit term course rosters in Course registration', '学期科目の名簿は「履修登録管理」で変更してください', 'Modifiez les listes des cours du semestre dans « Gestion des inscriptions »', 'Edita las listas de las asignaturas del semestre en «Gestión de matrículas»', 'Списки студентов на семестр можно изменить в разделе «Запись на курсы»', 'Altere as listas das disciplinas do semestre em “Gestão de matrículas”', 'Ändern Sie die Teilnehmerlisten für Semesterkurse unter „Kursanmeldungen“')
add('学期班课请在「开讲科目」里管理', 'Manage term classes in Course offerings', '学期制のクラスは「開講科目」で管理してください', 'Gérez les groupes du semestre dans « Cours proposés »', 'Gestiona los grupos del semestre en «Oferta académica»', 'Группы семестра можно изменить в разделе «Доступные курсы»', 'Gerencie as turmas do semestre em “Disciplinas ofertadas”', 'Verwalten Sie Semestergruppen unter „Kursangebot“')
add('科目所属校区不能修改', 'The course campus cannot be changed', '科目の所属キャンパスは変更できません', 'Le campus du cours ne peut pas être modifié', 'No se puede cambiar el campus de la asignatura', 'Нельзя изменить кампус дисциплины', 'Não é possível alterar o campus da disciplina', 'Der Kursstandort kann nicht geändert werden')
add('请选择已有的科目类别', 'Select an existing course category', '登録済みの科目区分を選択してください', 'Choisissez une catégorie de cours existante', 'Elige una categoría de asignatura existente', 'Выберите существующую категорию дисциплин', 'Selecione uma categoria de disciplina existente', 'Wählen Sie eine vorhandene Kurskategorie')
add('科目代码已存在', 'This course code is already in use', 'この科目コードは使用中です', 'Ce code de cours est déjà utilisé', 'El código de asignatura ya está en uso', 'Этот код дисциплины уже используется', 'Este código de disciplina já está em uso', 'Dieser Kurscode ist bereits vergeben')
add('先修科目不能包含自身或形成循环', 'A course cannot require itself, directly or indirectly', '自科目や循環参照になる科目は前提科目に指定できません', 'Un cours ne peut pas être son propre prérequis, directement ou indirectement', 'Una asignatura no puede ser requisito de sí misma, ni directa ni indirectamente', 'Дисциплина не может быть условием для самой себя, даже косвенно', 'Uma disciplina não pode ser pré-requisito de si mesma, nem indiretamente', 'Ein Kurs darf sich weder direkt noch indirekt selbst voraussetzen')
add('先修科目不可用', 'A prerequisite course is unavailable', '指定した前提科目は利用できません', 'Un cours prérequis est indisponible', 'Una asignatura previa obligatoria no está disponible', 'Предшествующая дисциплина недоступна', 'Uma disciplina exigida como pré-requisito está indisponível', 'Ein vorausgesetzter Kurs ist nicht verfügbar')
add('科目类别不能重复', 'Course categories must be unique', '科目区分が重複しています', 'Les catégories de cours doivent être distinctes', 'Las categorías de asignaturas no pueden repetirse', 'Категории дисциплин не должны повторяться', 'As categorias de disciplinas não podem se repetir', 'Kurskategorien dürfen nicht doppelt vorkommen')
add('不能移除仍在使用的科目类别', 'Cannot remove a course category that is still in use', '使用中の科目区分は削除できません', 'Impossible de supprimer une catégorie de cours encore utilisée', 'No se puede eliminar una categoría de asignatura en uso', 'Нельзя удалить используемую категорию дисциплин', 'Não é possível remover uma categoria de disciplina em uso', 'Eine verwendete Kurskategorie kann nicht entfernt werden')
add('科目已有开讲或成绩记录，只能停用', 'A course with offerings or grades can only be deactivated', '開講履歴または成績がある科目は無効化のみ可能です', 'Un cours déjà proposé ou noté peut uniquement être désactivé', 'Si la asignatura ya se ha ofertado o tiene notas, solo se puede desactivar', 'Дисциплину с курсами или оценками можно только отключить', 'Disciplinas com ofertas ou notas só podem ser desativadas', 'Kurse mit Angeboten oder Noten können nur deaktiviert werden')
add('该科目已被设为先修科目，只能停用', 'This course is a prerequisite and can only be deactivated', '前提科目に指定されているため、無効化のみ可能です', 'Ce cours est un prérequis et peut uniquement être désactivé', 'Esta asignatura es un requisito previo y solo se puede desactivar', 'Эту дисциплину можно только отключить: она обязательна для другой дисциплины', 'Esta disciplina é um pré-requisito e só pode ser desativada', 'Dieser Kurs wird vorausgesetzt und kann nur deaktiviert werden')
add('请先指定主讲老师', 'Assign a lead instructor first', '先に主担当教員を指定してください', 'Désignez d’abord un enseignant principal', 'Asigna primero al docente principal', 'Сначала назначьте ведущего преподавателя', 'Primeiro indique o docente responsável', 'Legen Sie zuerst die verantwortliche Lehrkraft fest')
add('请先配置对应的节次', 'Set up the required class periods first', '先に該当する時限を設定してください', 'Configurez d’abord les créneaux correspondants', 'Configura primero las franjas horarias correspondientes', 'Сначала настройте соответствующие пары', 'Primeiro configure os horários de aula correspondentes', 'Legen Sie zuerst die entsprechenden Stunden im Zeitraster fest')
add('课次不可取消或已变化，请重新预览', 'The session has changed or cannot be canceled. Refresh the preview', '授業が変更されたか、休講にできません。もう一度プレビューしてください', 'La séance a changé ou ne peut pas être annulée. Actualisez l’aperçu', 'La sesión ha cambiado o no puede cancelarse. Actualiza la vista previa', 'Занятие изменено или его нельзя отменить. Обновите предварительный просмотр', 'A aula mudou ou não pode ser cancelada. Atualize a prévia', 'Der Termin wurde geändert oder kann nicht abgesagt werden. Aktualisieren Sie die Vorschau')
add('主讲老师不可用', 'The lead instructor is unavailable', '指定した主担当教員は選択できません', 'L’enseignant principal est indisponible', 'El docente principal no está disponible', 'Ведущий преподаватель недоступен', 'O docente responsável está indisponível', 'Die verantwortliche Lehrkraft ist nicht verfügbar')
add('教室不可用', 'The room is unavailable', 'この教室は利用できません', 'La salle est indisponible', 'El aula no está disponible', 'Аудитория недоступна', 'A sala está indisponível', 'Der Raum ist nicht verfügbar')
add('请新建开讲科目以更换学期或科目', 'Create a new course offering to change the term or course', '学期や科目を変更するには、新しく開講科目を作成してください', 'Créez une nouvelle offre de cours pour changer de semestre ou de cours', 'Crea una nueva oferta para cambiar el semestre o la asignatura', 'Для смены семестра или дисциплины создайте новый курс', 'Crie uma nova oferta para mudar o semestre ou a disciplina', 'Um Semester oder Kurs zu ändern, erstellen Sie ein neues Kursangebot')
add('定员不能小于已占座位数', 'Capacity cannot be lower than the number of seats taken', '定員は確保済みの席数以上にしてください', 'La capacité ne peut pas être inférieure au nombre de places occupées', 'El total de plazas no puede ser inferior al de plazas ocupadas', 'Число мест не может быть меньше числа занятых мест', 'O total de vagas não pode ser menor que o de vagas ocupadas', 'Die Platzzahl darf nicht unter der Zahl belegter Plätze liegen')
add('已有选课记录，不能更换选课方式', 'The registration method cannot change once registration records exist', '履修登録の記録があるため、履修登録方式は変更できません', 'Des inscriptions existent déjà. Le mode d’inscription ne peut plus être modifié', 'Ya hay matrículas y no se puede cambiar el método de matrícula', 'Уже есть заявки, поэтому изменить способ записи нельзя', 'Já existem registros de matrícula. Não é possível mudar a forma de matrícula', 'Das Anmeldeverfahren kann bei bestehenden Anmeldeeinträgen nicht geändert werden')
add('已停用的科目不能新开讲', 'A deactivated course cannot be offered again', '無効な科目は新規開講できません', 'Un cours désactivé ne peut pas être proposé à nouveau', 'No se puede volver a ofertar una asignatura desactivada', 'Нельзя открыть новый курс по отключённой дисциплине', 'Não é possível criar uma oferta para uma disciplina desativada', 'Ein deaktivierter Kurs kann nicht neu angeboten werden')
add('同一时间不能重复排课', 'Cannot schedule two classes in the same time slot', '同じ時間帯に授業を重複して設定できません', 'Deux séances ne peuvent pas occuper le même créneau', 'No se pueden programar dos clases en la misma franja horaria', 'Нельзя назначить два занятия на одно время', 'Não é possível agendar duas aulas no mesmo horário', 'Eine Zeit darf nicht doppelt belegt werden')
add('时间割已变化，请刷新后重试', 'The timetable has changed. Refresh and try again', '時間割が変更されました。再読み込みしてやり直してください', 'L’emploi du temps a changé. Actualisez la page et réessayez', 'El horario ha cambiado. Actualiza la página y vuelve a intentarlo', 'Расписание изменилось. Обновите страницу и повторите попытку', 'A grade horária mudou. Atualize a página e tente novamente', 'Der Stundenplan wurde geändert. Laden Sie die Seite neu und versuchen Sie es erneut')
add('每周计划中的周次不能重复', 'Week numbers in the weekly plan must be unique', '授業計画の週番号が重複しています', 'Chaque numéro de semaine doit être unique dans le programme', 'No repitas números de semana en el plan semanal', 'В плане не должны повторяться номера недель', 'Não repita números de semanas no plano semanal', 'Wochennummern im Wochenplan dürfen sich nicht wiederholen')
add('请先取消已有选课', 'Cancel existing registrations first', '先に既存の履修登録を取り消してください', 'Annulez d’abord les inscriptions existantes', 'Anula primero las matrículas existentes', 'Сначала отмените существующие записи на курс', 'Primeiro cancele as matrículas existentes', 'Stornieren Sie zuerst die bestehenden Anmeldungen')
add('节次须从 1 连续编号，且时间依次递增、互不重叠', 'Number periods consecutively from 1, in chronological order without overlaps', '時限は1から連番にし、時間が重ならないように時刻順に設定してください', 'Numérotez les créneaux à partir de 1, sans sauts, dans l’ordre chronologique et sans chevauchement', 'Numera las franjas desde el 1 sin saltos, en orden cronológico y sin solapamientos', 'Пронумеруйте пары подряд с 1, в хронологическом порядке без пересечений', 'Numere os horários em sequência a partir de 1, em ordem cronológica e sem sobreposições', 'Nummerieren Sie die Stunden fortlaufend ab 1, in zeitlicher Reihenfolge und ohne Überschneidungen')
add('日期无效', 'Invalid date', '日付が無効です', 'Date non valide', 'Fecha no válida', 'Недопустимая дата', 'Data inválida', 'Ungültiges Datum')
add('学期起止日期无效或超过两年', 'The term dates are invalid or span more than two years', '学期の開始日・終了日が無効か、期間が2年を超えています', 'Les dates du semestre sont invalides ou couvrent plus de deux ans', 'Las fechas del semestre no son válidas o abarcan más de dos años', 'Даты семестра неверны или его срок превышает два года', 'As datas do semestre são inválidas ou abrangem mais de dois anos', 'Die Semesterdaten sind ungültig oder liegen mehr als zwei Jahre auseinander')
add('请检查选课期和修改期的先后顺序', 'Check the order of the registration and add/drop dates', '履修登録期間と履修修正期間の順序を確認してください', 'Vérifiez l’ordre des dates d’inscription et de modification', 'Comprueba el orden de las fechas de matrícula y de cambios', 'Проверьте порядок дат записи и внесения изменений', 'Confira a ordem das datas de matrícula e de ajustes', 'Prüfen Sie die Reihenfolge der Anmelde- und Änderungsfristen')
add('已有开讲科目，不能更换校区', 'The campus cannot be changed because course offerings already exist', '開講科目があるため、キャンパスは変更できません', 'Impossible de changer de campus car des cours sont déjà proposés', 'No se puede cambiar de campus porque ya se ofertan asignaturas', 'Нельзя изменить кампус, так как уже открыты курсы', 'Não é possível mudar de campus porque já há disciplinas ofertadas', 'Der Standort kann wegen bestehender Kursangebote nicht geändert werden')
add('已有开讲科目，不能删除学期', 'A term with course offerings cannot be deleted', '開講科目がある学期は削除できません', 'Impossible de supprimer un semestre avec des cours proposés', 'No se puede eliminar un semestre con asignaturas ofertadas', 'Нельзя удалить семестр с открытыми курсами', 'Não é possível excluir um semestre com disciplinas ofertadas', 'Ein Semester mit Kursangeboten kann nicht gelöscht werden')
add('节次仍在时间割中使用', 'This period is still in use in the timetable', 'この時限は時間割で使用中です', 'Ce créneau figure encore dans l’emploi du temps', 'Esta franja todavía se usa en el horario', 'Эта пара ещё используется в расписании', 'Este horário ainda está em uso na grade horária', 'Diese Stunde wird noch im Stundenplan verwendet')

// 选课、候补和抽签（含 eligibility 返回的拒绝原因）
add('请选择学员、学科或学年', 'Select students, a program or a year of study', '学生、学科、学年のいずれかを選択してください', 'Sélectionnez des élèves, une filière ou une année d’études', 'Elige estudiantes, un programa o un año de estudios', 'Выберите студентов, программу или год обучения', 'Selecione alunos, um curso ou um ano do curso', 'Wählen Sie Schüler, einen Studiengang oder ein Studienjahr')
add('每次最多登记 500 人，请缩小筛选范围', 'Register up to 500 students at a time. Narrow your filters', '一度に登録できるのは500名までです。条件を絞り込んでください', 'Limite de 500 inscriptions à la fois. Affinez les filtres', 'El máximo es de 500 estudiantes por lote. Acota los filtros', 'За раз можно записать до 500 студентов. Уточните фильтры', 'O limite é de 500 alunos por vez. Refine os filtros', 'Maximal 500 Anmeldungen auf einmal. Grenzen Sie die Auswahl ein')
add('强制登记必须填写理由', 'Enter a reason to override registration requirements', '条件を無視して登録する場合は理由を入力してください', 'Justifiez la dérogation aux conditions d’inscription', 'Indica un motivo para omitir los requisitos de matrícula', 'Укажите причину записи в обход требований', 'Justifique a matrícula sem validar os requisitos', 'Begründen Sie die Anmeldung ohne Prüfung der Voraussetzungen')
add('无空余名额或没有符合条件的候补学员', 'No seats available or no eligible students on the waitlist', '空席がないか、繰り上げ可能な学生がいません', 'Aucune place libre ou aucun élève admissible en liste d’attente', 'No quedan plazas o nadie en lista de espera cumple los requisitos', 'Нет свободных мест или подходящих студентов в очереди', 'Não há vagas ou alunos elegíveis na lista de espera', 'Keine freien Plätze oder keine berechtigten Personen auf der Warteliste')
add('选课记录已变化，请刷新后重试', 'Registration records have changed. Refresh and try again', '履修登録の内容が変更されました。再読み込みしてやり直してください', 'Les inscriptions ont changé. Actualisez la page et réessayez', 'Las matrículas han cambiado. Actualiza la página y vuelve a intentarlo', 'Записи на курсы изменились. Обновите страницу и повторите попытку', 'As matrículas mudaram. Atualize a página e tente novamente', 'Die Anmeldungen haben sich geändert. Laden Sie die Seite neu und versuchen Sie es erneut')
add('请选择本校区在籍学员', 'Select a student enrolled at this campus', 'このキャンパスに在籍する学生を選択してください', 'Sélectionnez un élève inscrit sur ce campus', 'Elige a un estudiante matriculado en este campus', 'Выберите студента, обучающегося в этом кампусе', 'Selecione um aluno matriculado neste campus', 'Wählen Sie eine an diesem Standort eingeschriebene Person')
add('同一学期不能重复选同一科目', 'You cannot register for the same course twice in one term', '同じ学期に同一科目を重複して履修登録できません', 'Impossible de s’inscrire deux fois au même cours dans un semestre', 'No se puede elegir dos veces la misma asignatura en un semestre', 'Нельзя дважды записаться на одну дисциплину в одном семестре', 'Não é possível se matricular duas vezes na mesma disciplina no mesmo semestre', 'Ein Kurs kann pro Semester nur einmal belegt werden')
add('与已选或已申请的科目时间冲突', 'The time conflicts with an existing registration or application', '履修登録済みまたは申請中の科目と時間が重なっています', 'Conflit d’horaire avec un cours déjà choisi ou demandé', 'El horario coincide con el de una asignatura matriculada o solicitada', 'Время совпадает с уже выбранным или запрошенным курсом', 'Há conflito de horário com uma disciplina já escolhida ou solicitada', 'Zeitüberschneidung mit einem bereits belegten oder beantragten Kurs')
add('超出本学期的学分上限', 'This would exceed the credit limit for the term', '今学期の履修単位上限を超えています', 'Le plafond de crédits du semestre serait dépassé', 'Se superaría el límite de créditos del semestre', 'Будет превышен лимит кредитов за семестр', 'O limite de créditos do semestre seria excedido', 'Die Punkteobergrenze für dieses Semester würde überschritten')
add('已通过该科目，不能重修', 'This course has already been passed and cannot be retaken', '修得済みのため、この科目は再履修できません', 'Ce cours a déjà été validé et ne peut pas être repris', 'La asignatura ya está aprobada y no se puede repetir', 'Дисциплина уже сдана, повторное прохождение недоступно', 'O aluno já foi aprovado nesta disciplina e não pode cursá-la novamente', 'Dieser bereits bestandene Kurs kann nicht wiederholt werden')
add('尚未通过全部先修科目', 'Not all prerequisite courses have been passed', 'すべての前提科目を修得する必要があります', 'Tous les cours prérequis doivent être validés', 'Falta aprobar alguna asignatura previa obligatoria', 'Сданы не все обязательные предшествующие дисциплины', 'Ainda faltam disciplinas exigidas como pré-requisito', 'Noch nicht alle vorausgesetzten Kurse wurden bestanden')
add('当前不在选课期或修改期', 'Registration and add/drop are currently closed', '現在は履修登録・履修修正の期間外です', 'Les inscriptions et modifications sont fermées', 'Los plazos de matrícula y de cambios están cerrados', 'Сейчас запись и внесение изменений закрыты', 'Os períodos de matrícula e de ajustes estão fechados', 'Anmeldungen und Änderungen sind derzeit nicht möglich')
add('该科目只能由教务登记', 'Only academic staff can register students for this course', 'この科目は教務担当者のみ登録できます', 'Seul le service de scolarité peut inscrire les élèves à ce cours', 'Solo secretaría puede matricular en esta asignatura', 'Записать на этот курс может только учебный отдел', 'Somente a secretaria pode fazer a matrícula nesta disciplina', 'Nur das Studienbüro kann für diesen Kurs anmelden')
add('该班已结课', 'This class has ended', 'このクラスはすでに終了しています', 'Les cours de ce groupe sont terminés', 'Las clases del grupo ya han terminado', 'Занятия в этой группе завершены', 'As aulas desta turma já terminaram', 'Der Unterricht dieser Gruppe ist beendet')
add('请等待抽签结束后再选课', 'Wait for the lottery to finish before registering', '抽選終了後に履修登録してください', 'Attendez la fin du tirage au sort pour vous inscrire', 'Espera a que termine el sorteo para matricularte', 'Дождитесь окончания жеребьёвки, чтобы записаться', 'Aguarde o fim do sorteio para se matricular', 'Melden Sie sich erst nach der Auslosung an')
add('已有该科目的选课记录', 'A registration already exists for this course', 'この科目にはすでに履修登録の記録があります', 'Une inscription existe déjà pour ce cours', 'Ya hay una matrícula para esta asignatura', 'Запись на эту дисциплину уже существует', 'Já existe uma matrícula nesta disciplina', 'Für diesen Kurs liegt bereits eine Anmeldung vor')
add('请先按候补顺序递补', 'Fill seats in waitlist order first', '先にキャンセル待ちの順番で繰り上げてください', 'Attribuez d’abord les places dans l’ordre de la liste d’attente', 'Asigna primero las plazas por orden de lista de espera', 'Сначала распределите места в порядке очереди', 'Primeiro preencha as vagas na ordem da lista de espera', 'Lassen Sie zuerst Personen in der Reihenfolge der Warteliste nachrücken')
add('该科目已满员', 'This course is full', 'この科目は定員に達しています', 'Ce cours est complet', 'No quedan plazas en esta asignatura', 'Свободных мест на курсе нет', 'Não há vagas nesta disciplina', 'Dieser Kurs ist ausgebucht')
add('没有可取消的选课记录', 'No registration to cancel', '取り消せる履修登録がありません', 'Aucune inscription à annuler', 'No hay matrículas que anular', 'Нет записей для отмены', 'Não há matrícula para cancelar', 'Es gibt keine stornierbare Anmeldung')
add('该学员已有科目成绩，不能取消选课', 'Cannot drop this course because the student already has a grade', 'この学生には科目成績があるため、履修登録を取り消せません', 'Impossible d’annuler cette inscription : l’élève a déjà une note pour ce cours', 'No se puede anular la matrícula porque el estudiante ya tiene nota en la asignatura', 'Нельзя отменить запись: у студента уже есть оценка по дисциплине', 'O aluno já tem nota nesta disciplina. Não é possível cancelar a matrícula', 'Die Anmeldung kann wegen einer bereits vorliegenden Kursnote nicht storniert werden')
add('请在正式选课期结束后对抽签科目执行抽签', 'Run the lottery only for lottery courses after regular registration closes', '通常の履修登録期間が終了してから、抽選対象の科目で抽選を実行してください', 'Lancez le tirage uniquement pour les cours concernés après la clôture des inscriptions normales', 'Realiza el sorteo solo para asignaturas por sorteo una vez cerrado el plazo ordinario de matrícula', 'Проводите жеребьёвку только для соответствующих курсов после окончания основного периода записи', 'Faça o sorteio apenas nas disciplinas com essa modalidade, após o fim das matrículas regulares', 'Losen Sie nur bei Kursen mit Losverfahren und erst nach Anmeldeschluss aus')
add('请选择有效的优先学科', 'Select a valid program for priority registration', '優先する有効な学科を選択してください', 'Choisissez une filière prioritaire valide', 'Elige un programa prioritario válido', 'Выберите действующую приоритетную программу', 'Selecione um curso prioritário válido', 'Wählen Sie einen gültigen Studiengang für den Vorrang')
add('该科目已抽签', 'The lottery for this course has already run', 'この科目の抽選は完了しています', 'Le tirage de ce cours a déjà eu lieu', 'El sorteo de esta asignatura ya se ha realizado', 'Жеребьёвка по этой дисциплине уже прошла', 'O sorteio desta disciplina já foi realizado', 'Die Plätze für diesen Kurs wurden bereits ausgelost')
add('没有待抽签的申请', 'No applications are awaiting the lottery', '抽選待ちの申請がありません', 'Aucune demande en attente de tirage', 'No hay solicitudes pendientes de sorteo', 'Нет заявок, ожидающих жеребьёвки', 'Nenhuma solicitação aguarda sorteio', 'Keine Anträge warten auf die Auslosung')

// 申请与审批
add('请重新上传文件', 'Upload the file again', 'ファイルを再度アップロードしてください', 'Veuillez renvoyer le fichier', 'Vuelve a subir el archivo', 'Загрузите файл заново', 'Envie o arquivo novamente', 'Laden Sie die Datei erneut hoch')
add('预置或已有申请的类型只能停用', 'Preset types and types with existing applications can only be deactivated', '初期設定の申請種別や申請履歴のある種別は無効化のみ可能です', 'Les types prédéfinis ou déjà utilisés dans des demandes peuvent uniquement être désactivés', 'Los tipos predefinidos o con solicitudes existentes solo se pueden desactivar', 'Предустановленные типы и типы с заявками можно только отключить', 'Tipos predefinidos ou com solicitações existentes só podem ser desativados', 'Vordefinierte oder bereits für Anträge verwendete Typen können nur deaktiviert werden')
add('申请已更新，请刷新后重试', 'The application has changed. Refresh and try again', '申請内容が更新されました。再読み込みしてやり直してください', 'La demande a été mise à jour. Actualisez la page et réessayez', 'La solicitud se ha actualizado. Actualiza la página y vuelve a intentarlo', 'Заявка обновлена. Обновите страницу и повторите попытку', 'A solicitação foi atualizada. Atualize a página e tente novamente', 'Der Antrag wurde aktualisiert. Laden Sie die Seite neu und versuchen Sie es erneut')
add('请上传申请附件', 'Upload an attachment for this application', '申請の添付ファイルをアップロードしてください', 'Joignez un fichier à la demande', 'Adjunta un archivo a la solicitud', 'Прикрепите файл к заявке', 'Envie um anexo para a solicitação', 'Laden Sie einen Anhang zum Antrag hoch')
add('份数应为正整数', 'The number of copies must be a positive integer', '部数は正の整数で入力してください', 'Le nombre d’exemplaires doit être un entier positif', 'El número de copias debe ser un entero positivo', 'Число экземпляров должно быть целым и положительным', 'O número de cópias deve ser um inteiro positivo', 'Die Anzahl der Exemplare muss eine positive ganze Zahl sein')
add('请填写理由', 'Enter a reason', '理由を入力してください', 'Indiquez le motif', 'Indica el motivo', 'Укажите причину', 'Informe o motivo', 'Geben Sie einen Grund an')

// 评分标准与成绩册
add('等级分界线必须从高到低排列，最后一级为 0', 'List grade thresholds in descending order, ending at 0', '評価の最低得点率は高い順に並べ、最後は0にしてください', 'Classez les seuils des mentions par ordre décroissant, jusqu’à 0', 'Ordena los umbrales de mayor a menor y termina en 0', 'Расположите пороги оценок по убыванию, последний порог должен быть равен 0', 'Ordene os limites dos conceitos do maior para o menor, terminando em 0', 'Ordnen Sie die Notengrenzen absteigend an. Die letzte muss 0 sein')
add('等级最多四个字', 'Grade labels can have up to 4 characters', '評価名は4文字以内で入力してください', 'Le libellé de la mention est limité à 4 caractères', 'La etiqueta de la calificación admite hasta 4 caracteres', 'Название оценки не должно превышать 4 символов', 'O nome do conceito pode ter até 4 caracteres', 'Die Notenbezeichnung darf höchstens 4 Zeichen enthalten')
add('请填写等级', 'Enter a grade label', '評価名を入力してください', 'Saisissez la mention', 'Indica la calificación', 'Укажите оценку', 'Informe o conceito', 'Geben Sie eine Notenbezeichnung ein')
add('请填写成绩项名称', 'Enter a grade item name', '評価項目名を入力してください', 'Indiquez le nom de l’élément noté', 'Escribe el nombre del elemento de evaluación', 'Введите название элемента оценивания', 'Informe o nome do item de avaliação', 'Geben Sie einen Namen für den Bewertungseintrag ein')
add('成绩项来源不正确', 'Invalid grade item source', '評価項目のデータ元が正しくありません', 'Source de l’élément noté non valide', 'El origen del elemento de evaluación no es válido', 'Неверный источник оценки', 'Origem inválida do item de avaliação', 'Ungültige Quelle für den Bewertungseintrag')
add('请仅为手动列设置满分', 'Set maximum scores only for manual columns', '満点は手入力欄にのみ設定してください', 'Définissez le maximum uniquement pour les colonnes manuelles', 'Define la puntuación máxima solo en las columnas manuales', 'Задавайте максимальный балл только для столбцов с ручным вводом', 'Defina a pontuação máxima apenas para colunas manuais', 'Legen Sie die Höchstpunktzahl nur für manuelle Spalten fest')
add('仅出勤率可指定日期范围', 'Only attendance rates can have a date range', '日付範囲を指定できるのは出席率のみです', 'Seul le taux de présence accepte une plage de dates', 'Solo se puede indicar un intervalo de fechas para la tasa de asistencia', 'Период можно указать только для процента посещаемости', 'Só é possível definir um período para a taxa de presença', 'Ein Zeitraum kann nur für die Anwesenheitsquote angegeben werden')
noun('分类', 'Category', '分類', 'Catégorie', 'Categoría', 'Категория', 'Categoria', 'Kategorie')
add('成绩来源不可用或不属于本班', 'The grade source is unavailable or belongs to another class', '成績のデータ元が利用できないか、このクラスに属していません', 'La source de la note est indisponible ou ne concerne pas ce groupe', 'El origen de la nota no está disponible o no pertenece al grupo', 'Источник оценки недоступен или не относится к этой группе', 'A origem da nota está indisponível ou não pertence à turma', 'Die Notenquelle ist nicht verfügbar oder gehört nicht zu dieser Gruppe')
add('该成绩项已加入', 'This grade item has already been added', 'この評価項目は追加済みです', 'Cet élément noté a déjà été ajouté', 'Este elemento de evaluación ya se ha añadido', 'Этот элемент оценивания уже добавлен', 'Este item de avaliação já foi adicionado', 'Dieser Bewertungseintrag wurde bereits hinzugefügt')
add('满分不能低于已录入的分数', 'The maximum cannot be lower than a score already entered', '満点は入力済みの点数以上にしてください', 'Le maximum ne peut pas être inférieur à une note déjà saisie', 'La puntuación máxima no puede ser inferior a una ya introducida', 'Максимальный балл не может быть ниже уже введённого', 'A pontuação máxima não pode ser menor que uma pontuação já lançada', 'Die Höchstpunktzahl darf nicht unter einer bereits erfassten Punktzahl liegen')
add('请提交本班全部成绩项的排序', 'Include all grade items for this class in the new order', 'このクラスの全評価項目の並び順を指定してください', 'Indiquez l’ordre de tous les éléments notés de ce groupe', 'Indica el orden de todos los elementos de evaluación del grupo', 'Укажите порядок всех элементов оценивания этой группы', 'Informe a ordem de todos os itens de avaliação da turma', 'Geben Sie die Reihenfolge aller Bewertungseinträge dieser Gruppe an')
add('学员重复或不在本班', 'A student is listed twice or is not in this class', '学生が重複しているか、このクラスに所属していません', 'Un élève figure plusieurs fois ou ne fait pas partie du groupe', 'Hay un estudiante duplicado o ajeno al grupo', 'Студент указан повторно или не состоит в этой группе', 'Um aluno está repetido ou não pertence à turma', 'Eine Person ist doppelt aufgeführt oder gehört nicht zu dieser Gruppe')
add('仅手动列可录入分数', 'Scores can only be entered in manual columns', '点数を入力できるのは手入力欄のみです', 'Seules les colonnes manuelles permettent de saisir des notes', 'Solo se pueden introducir puntos en las columnas manuales', 'Баллы можно вводить только в столбцы с ручным вводом', 'Só é possível lançar pontuações nas colunas manuais', 'Punkte können nur in manuellen Spalten eingegeben werden')
add('分数不能超过满分', 'The score cannot exceed the maximum', '点数は満点以下にしてください', 'La note ne peut pas dépasser le maximum', 'La puntuación no puede superar el máximo', 'Балл не может превышать максимум', 'A pontuação não pode ultrapassar o máximo', 'Die Punktzahl darf die Höchstpunktzahl nicht überschreiten')
add('请填写调整后的总分或等级', 'Enter the adjusted total score or grade', '調整後の総合点または評価を入力してください', 'Indiquez le total ou la mention après ajustement', 'Indica el total o la calificación tras el ajuste', 'Введите скорректированный итоговый балл или оценку', 'Informe o total ou o conceito após o ajuste', 'Geben Sie die angepasste Gesamtpunktzahl oder Note ein')
add('请填写调整理由', 'Enter a reason for the adjustment', '調整理由を入力してください', 'Indiquez le motif de l’ajustement', 'Indica el motivo del ajuste', 'Укажите причину корректировки', 'Informe o motivo do ajuste', 'Geben Sie einen Grund für die Anpassung ein')
add('请先移动或删除分类中的成绩项', 'Move or remove the grade items in this category first', '先に分類内の評価項目を移動または削除してください', 'Déplacez ou supprimez d’abord les éléments notés de cette catégorie', 'Primero mueve o elimina los elementos de evaluación de la categoría', 'Сначала переместите или удалите элементы оценивания из категории', 'Primeiro mova ou remova os itens de avaliação da categoria', 'Verschieben oder löschen Sie zuerst die Bewertungseinträge dieser Kategorie')
add('学员不在本班', 'The student is not in this class', 'この学生はこのクラスに所属していません', 'L’élève ne fait pas partie de ce groupe', 'El estudiante no pertenece a este grupo', 'Студент не состоит в этой группе', 'O aluno não pertence a esta turma', 'Diese Person gehört nicht zu dieser Gruppe')
add('分类编号不能重复', 'Category IDs must be unique', '分類IDが重複しています', 'Les identifiants des catégories doivent être uniques', 'Los identificadores de categoría no pueden repetirse', 'Идентификаторы категорий не должны повторяться', 'Os identificadores de categoria não podem se repetir', 'Kategorie-IDs dürfen sich nicht wiederholen')
add('请保留至少一个分类', 'Keep at least one category', '分類を1つ以上残してください', 'Conservez au moins une catégorie', 'Conserva al menos una categoría', 'Оставьте хотя бы одну категорию', 'Mantenha ao menos uma categoria', 'Behalten Sie mindestens eine Kategorie bei')
add('请先保存成绩册设置', 'Save the gradebook settings first', '先に成績簿の設定を保存してください', 'Enregistrez d’abord les paramètres du carnet de notes', 'Guarda primero los ajustes del libro de calificaciones', 'Сначала сохраните настройки журнала оценок', 'Primeiro salve as configurações do diário de notas', 'Speichern Sie zuerst die Einstellungen des Notenbuchs')

// 缺席补课与练习模式
add('至少选择一种点名状态', 'Select at least one attendance status', '出欠区分を1つ以上選択してください', 'Sélectionnez au moins un statut de présence', 'Selecciona al menos un estado de asistencia', 'Выберите хотя бы один статус посещаемости', 'Selecione pelo menos um status de presença', 'Wählen Sie mindestens einen Anwesenheitsstatus')
add('已取消的课次不能编辑补课说明', 'You cannot edit catch-up instructions for a canceled session', '休講になった授業の補講案内は編集できません', 'Les consignes de rattrapage d’une séance annulée ne sont pas modifiables', 'No puedes editar las instrucciones de recuperación de una sesión cancelada', 'Нельзя менять инструкции по отработке отменённого занятия', 'Não é possível editar as instruções de reposição de uma aula cancelada', 'Die Hinweise zum Nachholen einer abgesagten Stunde können nicht bearbeitet werden')
noun('补课内容', 'Catch-up material', '補講教材', 'Contenu de rattrapage', 'Material de recuperación', 'Материалы для отработки', 'Material de reposição', 'Material zum Nachholen')
add('补课说明最多 2000 字', 'Catch-up instructions can have up to 2,000 characters', '補講案内は2,000文字以内で入力してください', 'Les consignes de rattrapage sont limitées à 2 000 caractères', 'Las instrucciones de recuperación admiten hasta 2000 caracteres', 'В инструкциях по отработке допускается до 2000 символов', 'As instruções de reposição podem ter até 2.000 caracteres', 'Die Hinweise zum Nachholen dürfen höchstens 2.000 Zeichen enthalten')
add('最多添加 5 个链接', 'You can add up to 5 links', 'リンクは5件まで追加できます', 'Vous pouvez ajouter jusqu’à 5 liens', 'Puedes añadir hasta 5 enlaces', 'Можно добавить до 5 ссылок', 'É possível adicionar até 5 links', 'Sie können bis zu 5 Links hinzufügen')
add('链接标题最多 60 字', 'Link titles can have up to 60 characters', 'リンク名は60文字以内で入力してください', 'Le titre du lien est limité à 60 caractères', 'El título del enlace admite hasta 60 caracteres', 'Название ссылки не должно превышать 60 символов', 'O título do link pode ter até 60 caracteres', 'Der Linktitel darf höchstens 60 Zeichen enthalten')
add('请填写链接标题', 'Enter a link title', 'リンク名を入力してください', 'Indiquez le titre du lien', 'Escribe el título del enlace', 'Введите название ссылки', 'Informe o título do link', 'Geben Sie einen Linktitel ein')
add('链接只允许 http:// 或 https:// 开头', 'Links must start with http:// or https://', 'リンクは http:// または https:// で始めてください', 'Les liens doivent commencer par http:// ou https://', 'Los enlaces deben empezar por http:// o https://', 'Ссылка должна начинаться с http:// или https://', 'Os links devem começar com http:// ou https://', 'Links müssen mit http:// oder https:// beginnen')
add('链接地址过长', 'The URL is too long', 'URLが長すぎます', 'L’URL est trop longue', 'La URL es demasiado larga', 'Слишком длинный URL', 'O URL é muito longo', 'Die URL ist zu lang')
add('请填写链接地址', 'Enter the URL', 'URLを入力してください', 'Saisissez l’URL', 'Escribe la URL', 'Введите URL', 'Informe o URL', 'Geben Sie die URL ein')
add('只有班课课次支持缺席补课包', 'Catch-up packs are only available for group class sessions', '欠席者向けの補講教材はクラス授業にのみ設定できます', 'Les dossiers de rattrapage sont réservés aux séances en groupe', 'El material de recuperación solo está disponible para las clases en grupo', 'Материалы для отработки доступны только для групповых занятий', 'O material de reposição está disponível apenas para aulas em grupo', 'Material zum Nachholen gibt es nur für Gruppenunterricht')
add('没有权限管理该课次的补课内容', 'You cannot manage catch-up material for this session', 'この授業の補講教材を管理する権限がありません', 'Vous ne pouvez pas gérer le contenu de rattrapage de cette séance', 'No tienes permiso para gestionar el material de recuperación de esta sesión', 'Нет прав на управление материалами для отработки этого занятия', 'Você não tem permissão para gerenciar o material de reposição desta aula', 'Sie dürfen das Material zum Nachholen dieser Stunde nicht verwalten')
add('已有作答，不能切换练习模式', 'Practice mode cannot be changed once there are attempts', '解答履歴があるため、練習モードは切り替えられません', 'Le mode entraînement ne peut plus être modifié après une tentative', 'Ya hay intentos y no se puede cambiar el modo de práctica', 'Уже есть попытки, поэтому изменить режим тренировки нельзя', 'Já há tentativas. Não é possível mudar o modo de prática', 'Nach dem ersten Versuch kann der Übungsmodus nicht mehr geändert werden')
add('练习模式的测验不能开启公开链接', 'Practice quizzes cannot have public links', '練習モードの小テストには公開リンクを設定できません', 'Les quiz d’entraînement ne peuvent pas avoir de lien public', 'Los cuestionarios de práctica no admiten enlaces públicos', 'Для тренировочных тестов нельзя включить публичную ссылку', 'Testes no modo de prática não aceitam links públicos', 'Für Tests im Übungsmodus sind keine öffentlichen Links möglich')
add('已交卷，不能再核对', 'You cannot check answers after submission', '提出後は答え合わせができません', 'La vérification est impossible après l’envoi', 'No puedes comprobar las respuestas después de entregar', 'После сдачи теста проверить ответы нельзя', 'Não é possível conferir as respostas após o envio', 'Nach der Abgabe können Sie Antworten nicht mehr prüfen')
add('本次作答不支持逐题核对', 'Checking individual answers is unavailable for this attempt', '今回は1問ずつ答え合わせをすることはできません', 'La vérification question par question est indisponible pour cette tentative', 'En este intento no puedes comprobar las respuestas una a una', 'В этой попытке нельзя проверять ответы по одному', 'Esta tentativa não permite conferir uma resposta por vez', 'Bei diesem Versuch können Sie Antworten nicht einzeln prüfen')
add('主观题需要由老师批改，不能自动核对', 'A teacher must grade open-ended answers. They cannot be checked automatically', '記述式問題は教員が採点するため、自動で答え合わせはできません', 'Les réponses libres sont corrigées par l’enseignant et ne peuvent pas être vérifiées automatiquement', 'El docente debe corregir las respuestas abiertas. No se pueden comprobar automáticamente', 'Развёрнутые ответы проверяет преподаватель. Автоматическая проверка недоступна', 'O professor deve corrigir as respostas abertas. Não é possível conferi-las automaticamente', 'Freitextantworten werden von einer Lehrkraft bewertet und können nicht automatisch geprüft werden')
add('请先作答再核对', 'Answer the question before checking it', '解答してから答え合わせをしてください', 'Répondez avant de vérifier', 'Responde antes de comprobar', 'Сначала ответьте на вопрос', 'Responda antes de conferir', 'Beantworten Sie zuerst die Frage')
add('这道题已经核对过了', 'This answer has already been checked', 'この問題は答え合わせ済みです', 'Cette réponse a déjà été vérifiée', 'Esta respuesta ya se ha comprobado', 'Этот ответ уже проверен', 'Esta resposta já foi conferida', 'Diese Antwort wurde bereits geprüft')
add('练习模式的测验不能转入成绩', 'Practice quizzes cannot be transferred to Grades', '練習モードの小テストは成績管理に反映できません', 'Les quiz d’entraînement ne peuvent pas être transférés vers Notes', 'Los cuestionarios de práctica no se pueden transferir a Calificaciones', 'Тренировочные тесты нельзя перенести в «Оценки»', 'Testes no modo de prática não podem ser transferidos para Notas', 'Tests im Übungsmodus können nicht in die Noten übernommen werden')

// 学习报告
add('学习报告不存在或无权查看', 'Progress report not found or access denied', '学習レポートが見つからないか、閲覧権限がありません', 'Bilan de progression introuvable ou accès refusé', 'No se encuentra el informe de progreso o no tienes acceso', 'Отчёт об успеваемости не найден или нет прав на просмотр', 'Relatório de progresso não encontrado ou acesso negado', 'Lernbericht nicht gefunden oder Zugriff verweigert')
noun('学习报告', 'Progress report', '学習レポート', 'Bilan de progression', 'Informe de progreso', 'Отчёт об успеваемости', 'Relatório de progresso', 'Lernbericht')
add('无权查看该学员的学习报告', 'You cannot view this student’s progress reports', 'この学生の学習レポートを閲覧する権限がありません', 'Vous ne pouvez pas consulter les bilans de progression de cet élève', 'No tienes permiso para ver los informes de progreso de este estudiante', 'Нет прав на просмотр отчётов об успеваемости этого студента', 'Você não tem permissão para ver os relatórios de progresso deste aluno', 'Sie dürfen die Lernberichte dieser Person nicht einsehen')
add('班课不存在或无权操作', 'Class not found or action not permitted', 'クラスが見つからないか、操作権限がありません', 'Groupe introuvable ou action non autorisée', 'No se encuentra el grupo o no tienes permiso para realizar esta acción', 'Группа не найдена или нет прав на это действие', 'Turma não encontrada ou ação não permitida', 'Gruppe nicht gefunden oder Aktion nicht zulässig')
add('无权为该学员生成学习报告', 'You cannot create a progress report for this student', 'この学生の学習レポートを作成する権限がありません', 'Vous ne pouvez pas créer de bilan de progression pour cet élève', 'No tienes permiso para crear un informe de progreso de este estudiante', 'Нет прав на создание отчёта об успеваемости этого студента', 'Você não tem permissão para gerar um relatório de progresso deste aluno', 'Sie dürfen für diese Person keinen Lernbericht erstellen')
add('已发布的报告已冻结，请先撤回后再修改', 'Published reports are locked. Withdraw the report before editing it', '公開済みのレポートはロックされています。公開を取り消してから編集してください', 'Les bilans publiés sont verrouillés. Retirez le bilan avant de le modifier', 'Los informes publicados están bloqueados. Retira el informe antes de editarlo', 'Опубликованный отчёт заблокирован. Снимите его с публикации перед изменением', 'Relatórios publicados ficam bloqueados. Retire o relatório de publicação antes de editá-lo', 'Veröffentlichte Berichte sind gesperrt. Ziehen Sie den Bericht vor dem Bearbeiten zurück')
add('已发布的报告已冻结，请先撤回后再重新统计', 'Published reports are locked. Withdraw the report before recalculating its figures', '公開済みのレポートはロックされています。公開を取り消してから再集計してください', 'Les bilans publiés sont verrouillés. Retirez le bilan avant de recalculer les statistiques', 'Los informes publicados están bloqueados. Retira el informe antes de recalcular los datos', 'Опубликованный отчёт заблокирован. Снимите его с публикации перед пересчётом показателей', 'Relatórios publicados ficam bloqueados. Retire o relatório de publicação antes de recalcular os dados', 'Veröffentlichte Berichte sind gesperrt. Ziehen Sie den Bericht vor der Neuberechnung zurück')
add('该学习报告已发布', 'This progress report is already published', 'この学習レポートは公開済みです', 'Ce bilan de progression est déjà publié', 'Este informe de progreso ya está publicado', 'Этот отчёт об успеваемости уже опубликован', 'Este relatório de progresso já foi publicado', 'Dieser Lernbericht ist bereits veröffentlicht')
add('只有已发布的报告才能撤回', 'Only published reports can be withdrawn', '公開を取り消せるのは公開済みのレポートのみです', 'Seuls les bilans publiés peuvent être retirés', 'Solo se pueden retirar informes publicados', 'Снять с публикации можно только опубликованные отчёты', 'Só é possível retirar de publicação relatórios publicados', 'Nur veröffentlichte Berichte können zurückgezogen werden')
add('已发布的报告不能删除，请先撤回', 'Withdraw the published report before deleting it', '公開済みのレポートは公開を取り消してから削除してください', 'Retirez le bilan publié avant de le supprimer', 'Retira el informe publicado antes de eliminarlo', 'Перед удалением снимите отчёт с публикации', 'Retire o relatório de publicação antes de excluí-lo', 'Ziehen Sie den veröffentlichten Bericht vor dem Löschen zurück')
add('请选择 1 到 2 种报告语言', 'Select one or two report languages', 'レポートの言語を1つまたは2つ選択してください', 'Choisissez une ou deux langues pour le bilan', 'Selecciona uno o dos idiomas para el informe', 'Выберите один или два языка отчёта', 'Selecione um ou dois idiomas para o relatório', 'Wählen Sie eine oder zwei Berichtssprachen')
add('不支持的报告语言：{0}', 'Unsupported report language: {0}', 'レポートでサポートされていない言語です：{0}', 'Langue non prise en charge pour le bilan : {0}', 'Idioma no admitido para el informe: {0}', 'Неподдерживаемый язык отчёта: {0}', 'Idioma não aceito para o relatório: {0}', 'Nicht unterstützte Berichtssprache: {0}')
add('每项评语最多 3000 字', 'Each comment can have up to 3,000 characters', '各コメントは3,000文字以内で入力してください', 'Chaque commentaire est limité à 3 000 caractères', 'Cada comentario admite hasta 3000 caracteres', 'Каждый комментарий может содержать до 3000 символов', 'Cada comentário pode ter até 3.000 caracteres', 'Jeder Kommentar darf höchstens 3.000 Zeichen enthalten')
add('日期格式无效', 'Invalid date format', '日付の形式が正しくありません', 'Format de date non valide', 'Formato de fecha no válido', 'Неверный формат даты', 'Formato de data inválido', 'Ungültiges Datumsformat')
add('报告统计期间最长为 1 年', 'The reporting period cannot exceed one year', 'レポートの集計期間は最長1年です', 'La période du bilan est limitée à un an', 'El período del informe no puede superar un año', 'Период отчёта не может превышать один год', 'O período do relatório não pode ultrapassar um ano', 'Der Berichtszeitraum darf höchstens ein Jahr betragen')

// 课程公告与全校公告
add('无权查看或管理该班课的课程公告', 'You cannot view or manage announcements for this class', 'このクラスの授業のお知らせを閲覧・管理する権限がありません', 'Vous ne pouvez pas consulter ni gérer les annonces de ce cours', 'No tienes permiso para ver ni gestionar los avisos de esta clase', 'Нет прав на просмотр объявлений этой группы или управление ими', 'Você não tem permissão para ver ou gerenciar os avisos desta turma', 'Sie dürfen die Mitteilungen dieses Kurses weder einsehen noch verwalten')
add('无权查看该班课的课程公告', 'You cannot view announcements for this class', 'このクラスの授業のお知らせを閲覧する権限がありません', 'Vous ne pouvez pas consulter les annonces de ce cours', 'No tienes permiso para ver los avisos de esta clase', 'Нет прав на просмотр объявлений этой группы', 'Você não tem permissão para ver os avisos desta turma', 'Sie dürfen die Mitteilungen dieses Kurses nicht einsehen')
add('无权向该班课发布课程公告', 'You cannot post announcements to this class', 'このクラスに授業のお知らせを配信する権限がありません', 'Vous ne pouvez pas publier d’annonces pour ce cours', 'No tienes permiso para publicar avisos en esta clase', 'Нет прав на публикацию объявлений для этой группы', 'Você não tem permissão para publicar avisos para esta turma', 'Sie dürfen für diesen Kurs keine Mitteilungen veröffentlichen')
add('没有发布全校公告的权限', 'You cannot post school-wide announcements', '全校向けのお知らせを配信する権限がありません', 'Vous ne pouvez pas publier d’annonces pour tout l’établissement', 'No tienes permiso para publicar avisos para todo el centro', 'Нет прав на публикацию объявлений для всей школы', 'Você não tem permissão para publicar avisos para toda a escola', 'Sie dürfen keine schulweiten Mitteilungen veröffentlichen')
add('无权编辑该课程公告', 'You cannot edit this class announcement', 'この授業のお知らせを編集する権限がありません', 'Vous ne pouvez pas modifier cette annonce de cours', 'No tienes permiso para editar este aviso de clase', 'Нет прав на изменение этого объявления группы', 'Você não tem permissão para editar este aviso da turma', 'Sie dürfen diese Kursmitteilung nicht bearbeiten')
add('没有编辑全校公告的权限', 'You cannot edit school-wide announcements', '全校向けのお知らせを編集する権限がありません', 'Vous ne pouvez pas modifier les annonces destinées à tout l’établissement', 'No tienes permiso para editar avisos para todo el centro', 'Нет прав на изменение объявлений для всей школы', 'Você não tem permissão para editar avisos para toda a escola', 'Sie dürfen schulweite Mitteilungen nicht bearbeiten')
add('无权将公告关联到该班课', 'You cannot link announcements to this class', 'このクラスにお知らせを関連付ける権限がありません', 'Vous ne pouvez pas associer l’annonce à ce cours', 'No tienes permiso para vincular el aviso a esta clase', 'Нет прав на привязку объявления к этой группе', 'Você não tem permissão para vincular o aviso a esta turma', 'Sie dürfen die Mitteilung nicht mit diesem Kurs verknüpfen')
add('没有将课程公告改为全校公告的权限', 'You cannot change a class announcement to a school-wide announcement', '授業のお知らせを全校向けに変更する権限がありません', 'Vous ne pouvez pas étendre une annonce de cours à tout l’établissement', 'No tienes permiso para convertir un aviso de clase en un aviso para todo el centro', 'Нет прав на изменение объявления группы на общешкольное', 'Você não tem permissão para tornar um aviso de turma visível para toda a escola', 'Sie dürfen eine Kursmitteilung nicht in eine schulweite Mitteilung ändern')
add('无权删除该课程公告', 'You cannot delete this class announcement', 'この授業のお知らせを削除する権限がありません', 'Vous ne pouvez pas supprimer cette annonce de cours', 'No tienes permiso para eliminar este aviso de clase', 'Нет прав на удаление этого объявления группы', 'Você não tem permissão para excluir este aviso da turma', 'Sie dürfen diese Kursmitteilung nicht löschen')
add('没有删除全校公告的权限', 'You cannot delete school-wide announcements', '全校向けのお知らせを削除する権限がありません', 'Vous ne pouvez pas supprimer les annonces destinées à tout l’établissement', 'No tienes permiso para eliminar avisos para todo el centro', 'Нет прав на удаление объявлений для всей школы', 'Você não tem permissão para excluir avisos para toda a escola', 'Sie dürfen schulweite Mitteilungen nicht löschen')

// 科目成绩、学分与成绩单
add('学科所属校区不能修改', 'The program campus cannot be changed', '学科の所属キャンパスは変更できません', 'Le campus de la filière ne peut pas être modifié', 'No se puede cambiar el campus del programa', 'Нельзя изменить кампус программы', 'Não é possível mudar o campus do curso', 'Der Standort des Studiengangs kann nicht geändert werden')
add('该科目已取得学分', 'Credit has already been earned for this course', 'この科目の単位は修得済みです', 'Les crédits de ce cours sont déjà acquis', 'Ya se han obtenido los créditos de esta asignatura', 'Кредиты по этой дисциплине уже получены', 'Os créditos desta disciplina já foram obtidos', 'Die Leistungspunkte für diesen Kurs wurden bereits erworben')
add('除合格制外，每级都须设置 0 到 100 的绩点', 'Except for pass/fail scales, assign each grade a point value from 0 to 100', '合否制を除き、各評価のGPを0～100で設定してください', 'Sauf en mode réussite ou échec, attribuez de 0 à 100 points à chaque mention', 'Salvo en la escala de apto o no apto, asigna de 0 a 100 puntos a cada calificación', 'Для каждой оценки укажите от 0 до 100 баллов, кроме шкалы «зачёт/незачёт»', 'Exceto na escala de aprovação ou reprovação, atribua de 0 a 100 pontos a cada conceito', 'Außer bei „bestanden/nicht bestanden“ sind für jede Note 0 bis 100 Notenpunkte anzugeben')
add('请标明各等级是否及格，且至少要有一个及格等级', 'Mark each grade as passing or failing. At least one grade must be passing', '各評価の合否を指定し、少なくとも1つは合格にしてください', 'Indiquez pour chaque mention si elle valide le cours. Au moins une doit le valider', 'Indica si cada calificación es aprobatoria. Debe haber al menos una que lo sea', 'Укажите для каждой оценки, проходная ли она. Нужна хотя бы одна проходная оценка', 'Indique se cada conceito aprova ou reprova. Pelo menos um deve aprovar', 'Geben Sie für jede Note an, ob sie zum Bestehen reicht. Mindestens eine muss ausreichen')
add('等级名称不能重复', 'Grade labels must be unique', '評価名が重複しています', 'Les libellés des mentions doivent être uniques', 'Los nombres de las calificaciones no pueden repetirse', 'Названия оценок не должны повторяться', 'Os nomes dos conceitos não podem se repetir', 'Notenbezeichnungen dürfen sich nicht wiederholen')
add('请填写分数或选择等级，二选一', 'Enter a score or select a grade, but not both', '点数の入力と評価の選択は、どちらか一方にしてください', 'Saisissez une note chiffrée ou choisissez une mention, mais pas les deux', 'Introduce una puntuación o elige una calificación, pero no ambas', 'Укажите что-то одно: балл или оценку', 'Informe a pontuação ou selecione o conceito, mas não ambos', 'Geben Sie entweder eine Punktzahl ein oder wählen Sie eine Note')
add('请选择当前刻度中的等级', 'Select a grade from the current scale', '現在の評価基準にある評価を選択してください', 'Choisissez une mention du barème actuel', 'Elige una calificación de la escala actual', 'Выберите оценку из текущей шкалы', 'Selecione um conceito da escala atual', 'Wählen Sie eine Note aus der aktuellen Skala')
add('成绩状态已变化，请刷新后重试', 'The grade status has changed. Refresh and try again', '成績の状態が変更されました。再読み込みしてやり直してください', 'Le statut de la note a changé. Actualisez la page et réessayez', 'El estado de la calificación ha cambiado. Actualiza la página y vuelve a intentarlo', 'Статус оценки изменился. Обновите страницу и повторите попытку', 'O status da nota mudou. Atualize a página e tente novamente', 'Der Notenstatus wurde geändert. Laden Sie die Seite neu und versuchen Sie es erneut')
add('已提交的成绩须先退回才能修改', 'Submitted grades must be returned to draft before editing', '提出済みの成績は下書きに差し戻してから編集してください', 'Renvoyez les notes soumises en brouillon avant de les modifier', 'Devuelve las calificaciones enviadas a borrador antes de editarlas', 'Для изменения отправленных оценок сначала верните их в черновики', 'Devolva as notas enviadas ao rascunho antes de editá-las', 'Eingereichte Noten müssen vor der Bearbeitung als Entwurf zurückgegeben werden')
add('修改已确认的成绩必须填写理由', 'Enter a reason for changing a confirmed grade', '確定済みの成績を変更する理由を入力してください', 'Justifiez la modification de la note validée', 'Indica el motivo del cambio de la calificación confirmada', 'Укажите причину изменения утверждённой оценки', 'Informe o motivo da alteração da nota confirmada', 'Begründen Sie die Änderung der bestätigten Note')
add('退回成绩必须填写理由', 'Enter a reason for returning grades to draft', '成績の差し戻し理由を入力してください', 'Indiquez le motif du renvoi des notes en brouillon', 'Indica por qué devuelves las calificaciones a borrador', 'Укажите причину возврата оценок в черновики', 'Informe o motivo da devolução das notas ao rascunho', 'Begründen Sie die Rückgabe der Noten als Entwurf')
add('请先补齐所有学员的分数或等级', 'Enter a score or grade for every student first', '先に全学生の点数または評価を入力してください', 'Renseignez d’abord la note ou la mention de chaque élève', 'Primero indica la puntuación o calificación de cada estudiante', 'Сначала укажите балл или оценку для каждого студента', 'Primeiro informe a pontuação ou o conceito de todos os alunos', 'Erfassen Sie zuerst für alle Schüler eine Punktzahl oder Note')
add('等级刻度已变化，请重新核对草稿后提交', 'The grading scale has changed. Review the drafts again before submitting', '評価基準が変更されました。下書きを再確認してから提出してください', 'Le barème a changé. Revérifiez les brouillons avant de les soumettre', 'La escala ha cambiado. Revisa de nuevo los borradores antes de enviarlos', 'Шкала оценок изменилась. Проверьте черновики ещё раз перед отправкой', 'A escala de avaliação mudou. Confira os rascunhos novamente antes de enviar', 'Die Notenskala wurde geändert. Prüfen Sie die Entwürfe vor dem Einreichen erneut')
add('请先作废原成绩单再补发', 'Void the original transcript before issuing a replacement', '元の成績証明書を無効にしてから再発行してください', 'Annulez le relevé de notes original avant de le rééditer', 'Anula el certificado original antes de emitir otro', 'Перед повторной выдачей аннулируйте исходную выписку', 'Invalide o histórico original antes de emitir a segunda via', 'Erklären Sie den ursprünglichen Notenspiegel vor der Neuausstellung für ungültig')
add('该成绩单已补发', 'A replacement has already been issued for this transcript', 'この成績証明書は再発行済みです', 'Ce relevé de notes a déjà été réédité', 'Ya se ha emitido un duplicado de este certificado', 'Повторная выписка уже выдана', 'Já foi emitida uma segunda via deste histórico', 'Dieser Notenspiegel wurde bereits neu ausgestellt')
add('签发编号冲突，请重试', 'This issue number is already in use. Try again', '発行番号が重複しました。もう一度お試しください', 'Ce numéro de délivrance est déjà utilisé. Réessayez', 'Este número de expedición ya está en uso. Inténtalo de nuevo', 'Номер документа уже занят. Повторите попытку', 'Este número de emissão já está em uso. Tente novamente', 'Diese Ausstellungsnummer ist bereits vergeben. Versuchen Sie es erneut')
add('成绩单已作废', 'This transcript has been voided', 'この成績証明書は無効になっています', 'Ce relevé de notes a été annulé', 'Se ha anulado este certificado', 'Выписка аннулирована', 'Este histórico foi invalidado', 'Dieser Notenspiegel wurde für ungültig erklärt')

// 问卷、授课评价和测验个人安排
add('个人截止时间须晚于测验开始和原截止时间', 'The individual deadline must be later than the opening and original closing times', '個別の締切は開始日時と元の締切より後に設定してください', 'L’échéance individuelle doit suivre le début et l’échéance initiale', 'El plazo individual debe ser posterior al inicio y al plazo original', 'Индивидуальный срок должен быть позже начала и исходного срока', 'O prazo individual deve ser posterior ao início e ao prazo original', 'Die individuelle Frist muss nach Beginn und ursprünglicher Frist liegen')
add('请设置有效的个人安排', 'Set a valid deadline or add time or attempts', '締切の変更、時間延長、回数追加のいずれかを正しく設定してください', 'Modifiez la date limite, la durée ou les tentatives', 'Ajuste el plazo, el tiempo o los intentos', 'Задайте срок, добавочное время или попытки', 'Ajuste o prazo, o tempo ou as tentativas', 'Bitte Frist, Zeit oder Versuche anpassen')
add('问卷未开放或已结束', 'The survey is not open', 'アンケートは受付期間外です', 'Le questionnaire n’est pas ouvert', 'La encuesta no está abierta', 'Опрос недоступен', 'A pesquisa não está aberta', 'Die Umfrage ist nicht geöffnet')
add('转为线索须选择校区并关闭匿名', 'Choose a campus and turn off anonymity to collect leads', '見込み客の登録には校舎を選び、匿名を解除してください', 'Sélectionnez un campus et désactivez l’anonymat pour les prospects', 'Para registrar contactos, elija un campus y desactive el anonimato', 'Для регистрации контактов выберите филиал и отключите анонимность', 'Escolha uma unidade e desative o anonimato para cadastrar contatos', 'Für CRM-Kontakte Standort wählen und Anonymität deaktivieren')
add('请至少填写两个不同的选项', 'Enter at least two distinct options', '異なる選択肢を2つ以上入力してください', 'Saisissez au moins deux choix distincts', 'Introduzca al menos dos opciones distintas', 'Введите хотя бы два разных варианта', 'Informe ao menos duas opções distintas', 'Mindestens zwei verschiedene Optionen eingeben')
add('授课评价需要班课主讲老师', 'Assign a lead instructor to each class first', '先にクラスの担当講師を設定してください', 'Attribuez un enseignant à chaque classe', 'Asigne un docente a cada clase', 'Назначьте преподавателя для каждой группы', 'Atribua um professor a cada turma', 'Jeder Klasse zuerst eine Lehrkraft zuweisen')
add('没有符合条件的在籍学员', 'No eligible enrolled students', '対象の在籍学生がいません', 'Aucun élève inscrit éligible', 'No hay estudiantes matriculados que cumplan los requisitos', 'Нет подходящих зачисленных студентов', 'Nenhum aluno matriculado atende aos critérios', 'Keine passenden eingeschriebenen Schüler')
add('请检查第 {0} 题的回答', 'Check your answer to question {0}', '問{0}の回答を確認してください', 'Vérifiez la réponse à la question {0}', 'Revise la respuesta a la pregunta {0}', 'Проверьте ответ на вопрос {0}', 'Confira a resposta à pergunta {0}', 'Antwort auf Frage {0} prüfen')
add('回答内容过长', 'Your responses are too long', '回答が長すぎます', 'Vos réponses sont trop longues', 'Las respuestas son demasiado largas', 'Слишком длинные ответы', 'Respostas muito longas', 'Antworten zu lang')
add('每份问卷每 24 小时可提醒一次', 'Only one reminder per survey every 24 hours', 'リマインドはアンケートごとに24時間に1回までです', 'Une relance par questionnaire toutes les 24 h', 'Un recordatorio por encuesta cada 24 horas', 'Один раз в сутки для каждого опроса', 'Um lembrete por pesquisa a cada 24 horas', 'Eine Erinnerung je Umfrage alle 24 Stunden')
add('这份问卷已经提交', 'This survey has already been submitted', 'このアンケートには回答済みです', 'Ce questionnaire a déjà été envoyé', 'Esta encuesta ya se ha enviado', 'Ответы уже отправлены', 'Esta pesquisa já foi enviada', 'Diese Umfrage wurde bereits abgegeben')

// Shared sentence structures still produce a complete seven-language entry for each Chinese source.
function noun(source: string, ...texts: Texts) {
  add(`${source}不存在`, ...texts.map((text, i) => [
    `${text} not found`, `${text}が見つかりません`, `${text} introuvable`, `No se encuentra: ${text}`,
    `Не найдено: ${text}`, `Não encontrado: ${text}`, `${text} nicht gefunden`,
  ][i]!) as Texts)
}

noun('记录', 'Record', '記録', 'Enregistrement', 'Registro', 'Запись', 'Registro', 'Eintrag')
noun('客户', 'Customer', '顧客', 'Client', 'Cliente', 'Клиент', 'Cliente', 'Kunde')
noun('跟进记录', 'Follow-up record', '対応履歴', 'Suivi', 'Seguimiento', 'Запись контакта', 'Acompanhamento', 'Kontakteintrag')
noun('日报', 'Daily report', '日報', 'Rapport quotidien', 'Informe diario', 'Ежедневный отчёт', 'Relatório diário', 'Tagesbericht')
noun('机构', 'Organization', '提携機関', 'Organisme', 'Organización', 'Организация', 'Organização', 'Organisation')
noun('课程', 'Course', '講座', 'Cours', 'Curso', 'Курс', 'Curso', 'Kurs')
noun('缴费记录', 'Payment record', '入金記録', 'Paiement', 'Pago', 'Запись оплаты', 'Pagamento', 'Zahlungseintrag')
noun('学员', 'Student', '学生', 'Élève', 'Estudiante', 'Студент', 'Aluno', 'Schüler')
noun('私塾套餐', 'Tuition package', '受講プラン', 'Forfait de cours', 'Paquete de clases', 'Учебный пакет', 'Pacote de aulas', 'Unterrichtspaket')
noun('订单', 'Order', '申込', 'Commande', 'Pedido', 'Заказ', 'Pedido', 'Auftrag')
noun('教室', 'Classroom', '教室', 'Salle', 'Aula', 'Аудитория', 'Sala', 'Unterrichtsraum')
noun('班课', 'Group class', '集団授業クラス', 'Classe collective', 'Clase grupal', 'Группа', 'Turma', 'Gruppenkurs')
noun('默认教室', 'Default classroom', '既定の教室', 'Salle par défaut', 'Aula predeterminada', 'Аудитория по умолчанию',
  'Sala padrão', 'Standardraum')
noun('任课老师', 'Assigned teacher', '担当講師', 'Enseignant responsable', 'Docente asignado', 'Назначенный преподаватель',
  'Professor responsável', 'Zuständige Lehrkraft')
noun('课次', 'Lesson', '授業', 'Séance', 'Sesión', 'Занятие', 'Aula', 'Unterrichtstermin')
noun('老师', 'Teacher', '講師', 'Enseignant', 'Docente', 'Преподаватель', 'Professor', 'Lehrkraft')
noun('VIP 课时包', 'VIP lesson package', '個別指導の受講時間パック', 'Forfait VIP', 'Paquete VIP', 'Пакет VIP', 'Pacote VIP', 'VIP-Stundenpaket')
noun('校区', 'Campus', '校舎', 'Site', 'Sede', 'Филиал', 'Unidade', 'Standort')
noun('文书申请', 'Document request', '書類添削の申請', 'Demande de correction', 'Solicitud de revisión', 'Заявка на проверку документов',
  'Solicitação de revisão', 'Antrag auf Dokumentenkorrektur')
noun('时间段', 'Time slot', '予約枠', 'Créneau', 'Franja horaria', 'Временной интервал', 'Horário', 'Zeitfenster')
noun('关联的时间段', 'Linked time slot', '関連する予約枠', 'Créneau associé', 'Franja vinculada', 'Связанный интервал',
  'Horário vinculado', 'Verknüpftes Zeitfenster')
noun('主持老师', 'Host teacher', '面談担当講師', 'Enseignant animateur', 'Docente responsable', 'Ведущий преподаватель',
  'Professor responsável', 'Betreuende Lehrkraft')
noun('通知', 'Notice', 'お知らせ', 'Annonce', 'Aviso', 'Уведомление', 'Aviso', 'Mitteilung')
noun('资料', 'Resource', '資料', 'Ressource', 'Recurso', 'Материал', 'Material', 'Material')
noun('打印申请', 'Print request', '印刷申請', "Demande d'impression", 'Solicitud de impresión', 'Заявка на печать',
  'Solicitação de impressão', 'Druckantrag')
noun('员工', 'Staff member', '職員', 'Employé', 'Empleado', 'Сотрудник', 'Funcionário', 'Mitarbeiter')
noun('申报记录', 'Submitted claim', '申請記録', 'Déclaration', 'Declaración', 'Заявка', 'Declaração', 'Antrag')
noun('角色', 'Role', '権限ロール', 'Rôle', 'Rol', 'Роль', 'Perfil', 'Rolle')
noun('工号', 'Staff ID', '職員番号', 'Matricule', 'Número de empleado', 'Табельный номер', 'Matrícula', 'Personalnummer')

function input(source: string, ...texts: Texts) {
  add(`请填写${source}`, ...texts.map((text, i) => [
    `Please enter ${text}`, `${text}を入力してください`, `Veuillez saisir ${text}`, `Introduzca ${text}`,
    `Укажите ${text}`, `Informe ${text}`, `Bitte ${text} eingeben`,
  ][i]!) as Texts)
}
input('客户姓名', 'the customer name', '顧客名', 'le nom du client', 'el nombre del cliente', 'имя клиента', 'o nome do cliente', 'den Kundennamen')
input('跟进内容', 'follow-up notes', '対応内容', 'le suivi', 'el seguimiento', 'содержание контакта', 'o acompanhamento', 'die Kontaktnotizen')
input('今日工作', "today's work", '本日の業務内容', 'le travail du jour', 'el trabajo de hoy', 'работу за сегодня', 'o trabalho de hoje', 'die heutige Arbeit')
input('机构名称', 'the organization name', '機関名', "le nom de l'organisme", 'el nombre de la organización', 'название организации',
  'o nome da organização', 'den Organisationsnamen')
input('渠道名称', 'the channel name', '紹介経路名', 'le nom du canal', 'el nombre del canal', 'название канала', 'o nome do canal', 'den Kanalnamen')
input('缴费金额', 'the payment amount', '入金額', 'le montant du paiement', 'el importe del pago', 'сумму оплаты', 'o valor do pagamento', 'den Zahlbetrag')
input('课程名称', 'the course name', '講座名', 'le nom du cours', 'el nombre del curso', 'название курса', 'o nome do curso', 'den Kursnamen')
input('价格', 'the price', '価格', 'le prix', 'el precio', 'цену', 'o preço', 'den Preis')
input('退费金额', 'the refund amount', '返金額', 'le montant du remboursement', 'el importe del reembolso', 'сумму возврата',
  'o valor do reembolso', 'den Erstattungsbetrag')
input('教室名称', 'the classroom name', '教室名', 'le nom de la salle', 'el nombre del aula', 'название аудитории', 'o nome da sala', 'den Raumnamen')
input('班级名称', 'the class name', 'クラス名', 'le nom de la classe', 'el nombre de la clase', 'название группы', 'o nome da turma', 'den Klassennamen')
input('占用事由（标题）', 'a reason for the reservation (title)', '使用目的（件名）', 'le motif de réservation (titre)',
  'el motivo de la reserva (título)', 'причину бронирования (заголовок)', 'o motivo da reserva (título)', 'den Belegungsgrund (Titel)')
input('授课内容', 'the lesson content', '授業内容', 'le contenu du cours', 'el contenido de la clase', 'содержание занятия',
  'o conteúdo da aula', 'den Unterrichtsinhalt')
input('课时包名称', 'the lesson package name', '受講時間パック名', 'le nom du forfait', 'el nombre del paquete', 'название пакета',
  'o nome do pacote', 'den Stundenpaketnamen')
input('标题', 'a title', '件名', 'un titre', 'un título', 'заголовок', 'um título', 'einen Titel')
input('内容', 'the content', '内容', 'le contenu', 'el contenido', 'содержание', 'o conteúdo', 'den Inhalt')
input('工作内容', 'the work description', '業務内容', 'le travail effectué', 'el trabajo realizado', 'описание работы',
  'a descrição do trabalho', 'die Tätigkeitsbeschreibung')
input('姓名', 'a name', '氏名', 'un nom', 'un nombre', 'имя', 'um nome', 'einen Namen')
input('校区代码', 'the campus code', '校舎コード', 'le code du site', 'el código de la sede', 'код филиала', 'o código da unidade', 'den Standortcode')
input('校区名称', 'the campus name', '校舎名', 'le nom du site', 'el nombre de la sede', 'название филиала', 'o nome da unidade', 'den Standortnamen')
input('角色名称', 'the role name', 'ロール名', 'le nom du rôle', 'el nombre del rol', 'название роли', 'o nome do perfil', 'den Rollennamen')
input('分类', 'a category', '分類', 'une catégorie', 'una categoría', 'категорию', 'uma categoria', 'eine Kategorie')
input('工号', 'a staff ID', '職員番号', 'un matricule', 'un número de empleado', 'табельный номер', 'uma matrícula', 'eine Personalnummer')

function select(source: string, ...texts: Texts) {
  add(`请选择${source}`, ...texts.map((text, i) => [
    `Please select ${text}`, `${text}を選択してください`, `Veuillez sélectionner ${text}`, `Seleccione ${text}`,
    `Выберите ${text}`, `Selecione ${text}`, `Bitte ${text} auswählen`,
  ][i]!) as Texts)
}
select('校区', 'a campus', '校舎', 'un site', 'una sede', 'филиал', 'uma unidade', 'einen Standort')
select('客户', 'a customer', '顧客', 'un client', 'un cliente', 'клиента', 'um cliente', 'einen Kunden')
select('跟进方式', 'a follow-up method', '対応方法', 'un mode de suivi', 'un método de seguimiento', 'способ контакта',
  'um método de acompanhamento', 'eine Kontaktmethode')
select('缴费方式', 'a payment method', '支払方法', 'un mode de paiement', 'un método de pago', 'способ оплаты', 'uma forma de pagamento', 'eine Zahlungsart')
select('私塾套餐', 'a tuition package', '受講プラン', 'un forfait de cours', 'un paquete de clases', 'учебный пакет', 'um pacote de aulas', 'ein Unterrichtspaket')
select('班级分配', 'a class assignment', 'クラス割当', 'une affectation de classe', 'una asignación de clase', 'распределение по группам',
  'uma alocação de turma', 'eine Klassenzuweisung')
select('学员', 'a student', '学生', 'un élève', 'un estudiante', 'студента', 'um aluno', 'einen Schüler')
select('学生', 'a student', '学生', 'un élève', 'un estudiante', 'студента', 'um aluno', 'einen Schüler')
select('班课', 'a group class', '集団授業クラス', 'une classe collective', 'una clase grupal', 'группу', 'uma turma', 'einen Gruppenkurs')
select(' VIP 课时包', 'a VIP lesson package', '個別指導の受講時間パック', 'un forfait VIP', 'un paquete VIP', 'пакет VIP', 'um pacote VIP', 'ein VIP-Stundenpaket')
select('日期', 'a date', '日付', 'une date', 'una fecha', 'дату', 'uma data', 'ein Datum')
select('星期', 'a weekday', '曜日', 'un jour de la semaine', 'un día de la semana', 'день недели', 'um dia da semana', 'einen Wochentag')
select('课次', 'a lesson', '授業', 'une séance', 'una sesión', 'занятие', 'uma aula', 'einen Unterrichtstermin')
select('申报记录', 'a submitted claim', '申請記録', 'une déclaration', 'una declaración', 'заявку', 'uma declaração', 'einen Antrag')
select('最终学历', 'the highest qualification', '最終学歴', 'le dernier diplôme', 'el nivel educativo más alto', 'уровень образования',
  'a formação mais alta', 'den höchsten Bildungsabschluss')

add('请先登录', 'Please sign in first', 'ログインしてください', "Veuillez d’abord vous connecter", 'Inicie sesión primero',
  'Сначала войдите в систему', 'Entre primeiro', 'Bitte zuerst anmelden')
add('参数错误', 'Invalid parameters', '入力内容に誤りがあります', 'Paramètres invalides', 'Parámetros no válidos',
  'Некорректные параметры', 'Parâmetros inválidos', 'Ungültige Parameter')
add('参数错误（{0}）：{1}', 'Invalid parameter ({0}): {1}', '入力エラー（{0}）：{1}', 'Paramètre invalide ({0}) : {1}',
  'Parámetro no válido ({0}): {1}', 'Некорректный параметр ({0}): {1}', 'Parâmetro inválido ({0}): {1}', 'Ungültiger Parameter ({0}): {1}')
add('参数错误：{0}', 'Invalid parameters: {0}', '入力エラー：{0}', 'Paramètres invalides : {0}', 'Parámetros no válidos: {0}',
  'Некорректные параметры: {0}', 'Parâmetros inválidos: {0}', 'Ungültige Parameter: {0}')
add('数据重复（唯一字段已存在）', 'Duplicate data (a unique value already exists)', 'データが重複しています（一意の項目が既に存在します）',
  'Doublon (une valeur unique existe déjà)', 'Datos duplicados (ya existe un valor único)', 'Дубликат данных (уникальное значение уже существует)',
  'Dados duplicados (um valor único já existe)', 'Doppelte Daten (eindeutiger Wert bereits vorhanden)')
add('存在关联数据，无法操作', 'Related data prevents this operation', '関連データがあるため操作できません',
  'Des données liées empêchent cette opération', 'Los datos relacionados impiden esta operación', 'Связанные данные препятствуют операции',
  'Dados vinculados impedem esta operação', 'Verknüpfte Daten verhindern diesen Vorgang')
add('服务器内部错误', 'Internal server error', 'サーバー内部エラー', 'Erreur interne du serveur', 'Error interno del servidor',
  'Внутренняя ошибка сервера', 'Erro interno do servidor', 'Interner Serverfehler')
add('没有权限执行此操作', 'You do not have permission to perform this operation', 'この操作を行う権限がありません',
  "Vous n’avez pas l’autorisation d’effectuer cette opération", 'No tiene permiso para realizar esta operación',
  'У вас нет прав на эту операцию', 'Você não tem permissão para esta operação', 'Sie haben keine Berechtigung für diesen Vorgang')
add('密码需同时包含字母和数字', 'The password must contain letters and numbers', 'パスワードには英字と数字の両方を含めてください',
  'Le mot de passe doit contenir des lettres et des chiffres', 'La contraseña debe contener letras y números',
  'Пароль должен содержать буквы и цифры', 'A senha deve conter letras e números', 'Das Passwort muss Buchstaben und Zahlen enthalten')
add('密码最多 64 位', 'The password must be at most 64 characters', 'パスワードは64文字以内にしてください',
  'Le mot de passe est limité à 64 caractères', 'La contraseña admite hasta 64 caracteres', 'Пароль должен содержать не более 64 символов',
  'A senha deve ter no máximo 64 caracteres', 'Das Passwort darf höchstens 64 Zeichen enthalten')
add('密码至少 8 位', 'The password must be at least 8 characters', 'パスワードは8文字以上にしてください',
  'Le mot de passe doit contenir au moins 8 caractères', 'La contraseña debe tener al menos 8 caracteres',
  'Пароль должен содержать не менее 8 символов', 'A senha deve ter pelo menos 8 caracteres', 'Das Passwort muss mindestens 8 Zeichen enthalten')
add('链接验证失败次数过多，请稍后再试', 'Too many failed link checks. Please try again later.', 'リンクの確認に何度も失敗しました。時間をおいて再度お試しください。', 'Trop de tentatives de vérification du lien ont échoué. Veuillez réessayer plus tard.', 'Demasiados intentos fallidos de verificar el enlace. Inténtalo más tarde.', 'Слишком много неудачных попыток проверки ссылки. Повторите попытку позже.', 'Muitas tentativas de verificar o link falharam. Tente novamente mais tarde.', 'Zu viele fehlgeschlagene Linkprüfungen. Bitte versuchen Sie es später erneut.')
add('登录失败次数过多，请 {0} 分钟后再试', 'Too many failed sign-in attempts. Try again in {0} minutes',
  'ログインの失敗回数が上限に達しました。{0}分後に再度お試しください', 'Trop de tentatives échouées. Réessayez dans {0} minutes',
  'Demasiados intentos fallidos. Vuelva a intentarlo en {0} minutos', 'Слишком много неудачных попыток входа. Повторите через {0} мин.',
  'Muitas tentativas de acesso sem sucesso. Tente novamente em {0} minutos', 'Zu viele fehlgeschlagene Anmeldungen. In {0} Minuten erneut versuchen')
add('未知上传类型 {0}', 'Unknown upload type: {0}', '不明なアップロード種別：{0}', 'Type de téléversement inconnu : {0}',
  'Tipo de carga desconocido: {0}', 'Неизвестный тип загрузки: {0}', 'Tipo de envio desconhecido: {0}', 'Unbekannter Uploadtyp: {0}')
add('没有收到文件', 'No file received', 'ファイルが届いていません', 'Aucun fichier reçu', 'No se ha recibido ningún archivo',
  'Файл не получен', 'Nenhum arquivo recebido', 'Keine Datei empfangen')
add('仅支持 {0} 格式', 'Only {0} formats are supported', '{0}形式のみ対応しています', 'Seuls les formats {0} sont acceptés',
  'Solo se admiten los formatos {0}', 'Поддерживаются только форматы {0}', 'Somente os formatos {0} são aceitos', 'Nur die Formate {0} werden unterstützt')
add('文件过大（上限 20MB）', 'File too large (maximum 20 MB)', 'ファイルが大きすぎます（上限20MB）', 'Fichier trop volumineux (20 Mo maximum)',
  'Archivo demasiado grande (máximo 20 MB)', 'Файл слишком большой (максимум 20 МБ)', 'Arquivo muito grande (máximo de 20 MB)', 'Datei zu groß (maximal 20 MB)')
add('文件内容与扩展名不符', 'The file content does not match its extension', 'ファイルの内容と拡張子が一致しません',
  'Le contenu du fichier ne correspond pas à son extension', 'El contenido del archivo no coincide con su extensión',
  'Содержимое файла не соответствует расширению', 'O conteúdo do arquivo não corresponde à extensão', 'Dateiinhalt und Dateiendung stimmen nicht überein')
add('非法路径', 'Invalid path', '無効なパスです', 'Chemin invalide', 'Ruta no válida', 'Недопустимый путь', 'Caminho inválido', 'Ungültiger Pfad')
add('账号或密码错误', 'Incorrect account or password', 'アカウントまたはパスワードが正しくありません', 'Identifiant ou mot de passe incorrect',
  'Cuenta o contraseña incorrecta', 'Неверная учётная запись или пароль', 'Conta ou senha incorreta', 'Konto oder Passwort falsch')
add('账号或密码错误，已锁定 {0} 分钟', 'Incorrect account or password. Locked for {0} minutes',
  'アカウントまたはパスワードが正しくありません。{0}分間ロックされました', 'Identifiant ou mot de passe incorrect. Blocage de {0} minutes',
  'Cuenta o contraseña incorrecta. Bloqueo de {0} minutos', 'Неверная учётная запись или пароль. Блокировка на {0} мин.',
  'Conta ou senha incorreta. Bloqueio por {0} minutos', 'Konto oder Passwort falsch. Für {0} Minuten gesperrt')
add('账号或密码错误（再错 {0} 次将锁定 {1} 分钟）', 'Incorrect account or password ({0} more failed attempts will lock the account for {1} minutes)',
  'アカウントまたはパスワードが正しくありません（あと{0}回失敗すると{1}分間ロックされます）',
  'Identifiant ou mot de passe incorrect (blocage de {1} minutes après {0} autres échecs)',
  'Cuenta o contraseña incorrecta ({0} fallos más provocarán un bloqueo de {1} minutos)',
  'Неверная учётная запись или пароль (ещё {0} неудачных попыток приведут к блокировке на {1} мин.)',
  'Conta ou senha incorreta (mais {0} falhas causarão bloqueio por {1} minutos)',
  'Konto oder Passwort falsch (nach {0} weiteren Fehlversuchen erfolgt eine Sperre von {1} Minuten)')
add('账号已锁定，请联系管理员', 'Account locked. Contact an administrator', 'アカウントがロックされています。管理者に連絡してください',
  'Compte bloqué. Contactez un administrateur', 'Cuenta bloqueada. Contacte con un administrador', 'Учётная запись заблокирована. Обратитесь к администратору',
  'Conta bloqueada. Entre em contato com o administrador', 'Konto gesperrt. Bitte die Administration kontaktieren')
add('学生端账号未开通', 'Student portal access has not been enabled', '学生用アカウントが有効になっていません',
  "L’accès au portail élève n’est pas activé", 'El acceso al portal del estudiante no está activado',
  'Доступ к порталу студента не включён', 'O acesso ao portal do aluno não está ativado', 'Der Zugang zum Schülerportal ist nicht aktiviert')
add('新密码不能与原密码相同', 'The new password must differ from the current password', '新しいパスワードは現在のものと異なるものにしてください',
  'Le nouveau mot de passe doit être différent de l’ancien', 'La nueva contraseña debe ser distinta de la actual',
  'Новый пароль должен отличаться от текущего', 'A nova senha deve ser diferente da atual', 'Das neue Passwort muss sich vom bisherigen unterscheiden')
add('原密码错误', 'Incorrect current password', '現在のパスワードが正しくありません', 'Ancien mot de passe incorrect',
  'Contraseña actual incorrecta', 'Неверный текущий пароль', 'Senha atual incorreta', 'Bisheriges Passwort falsch')
add('没有上传站点 Logo 的权限', 'You do not have permission to upload the site logo', 'サイトロゴをアップロードする権限がありません',
  'Vous ne pouvez pas téléverser le logo du site', 'No tiene permiso para subir el logotipo del sitio', 'У вас нет прав на загрузку логотипа сайта',
  'Você não tem permissão para enviar o logotipo do site', 'Keine Berechtigung zum Hochladen des Website-Logos')

add('回收站仅在「全部客户」中可用', 'The recycle bin is only available under All Customers', 'ゴミ箱は「すべての顧客」でのみ利用できます',
  'La corbeille est accessible uniquement dans Tous les clients', 'La papelera solo está disponible en Todos los clientes',
  'Корзина доступна только в разделе «Все клиенты»', 'A lixeira só está disponível em Todos os clientes', 'Der Papierkorb ist nur unter Alle Kunden verfügbar')
add('无权查看该客户', 'You cannot view this customer', 'この顧客を閲覧する権限がありません', 'Vous ne pouvez pas consulter ce client',
  'No puede ver este cliente', 'У вас нет прав на просмотр клиента', 'Você não pode visualizar este cliente', 'Keine Berechtigung zum Anzeigen dieses Kunden')
add('只有拥有「全部客户」权限才能指定其他负责人', 'The All Customers permission is required to assign another owner',
  '別の担当者を指定するには「すべての顧客」の権限が必要です', 'Le droit Tous les clients est requis pour désigner un autre responsable',
  'Se requiere el permiso Todos los clientes para asignar otro responsable', 'Для назначения другого ответственного нужно право «Все клиенты»',
  'É necessária a permissão Todos os clientes para atribuir outro responsável', 'Für einen anderen Verantwortlichen ist das Recht Alle Kunden erforderlich')
add('只能在本校区新建客户', 'You can only create customers at your campus', '顧客は所属校舎でのみ登録できます',
  'Vous pouvez créer des clients uniquement sur votre site', 'Solo puede crear clientes en su sede', 'Можно создавать клиентов только в своём филиале',
  'Você só pode cadastrar clientes na sua unidade', 'Kunden können nur am eigenen Standort angelegt werden')
add('「已签约」只能通过学员报名自动设置', 'Signed status is set automatically through student enrollment',
  '「契約済み」は入学手続きにより自動設定されます', 'Le statut Signé est défini automatiquement lors de l’inscription',
  'El estado Contratado se establece automáticamente al inscribir al estudiante', 'Статус «Договор заключён» задаётся автоматически при зачислении',
  'O status Contratado é definido automaticamente pela matrícula', 'Der Status Vertrag abgeschlossen wird bei der Einschreibung automatisch gesetzt')
add('无权把客户转到其他校区', 'You cannot transfer customers to another campus', '顧客を他校舎に移す権限がありません',
  'Vous ne pouvez pas transférer les clients vers un autre site', 'No puede transferir clientes a otra sede', 'Нет прав на перевод клиентов в другой филиал',
  'Você não pode transferir clientes para outra unidade', 'Keine Berechtigung zum Übertragen von Kunden an andere Standorte')
add('已签约客户的状态不能手工修改', 'Signed customer status cannot be changed manually', '契約済みの顧客の状態は手動で変更できません',
  'Le statut d’un client ayant signé ne peut pas être modifié manuellement', 'El estado de un cliente contratado no se puede cambiar manualmente',
  'Статус клиента с договором нельзя менять вручную', 'O status de clientes contratados não pode ser alterado manualmente',
  'Der Status von Kunden mit Vertrag kann nicht manuell geändert werden')
add('该客户已转为学员，不能删除', 'This customer has become a student and cannot be deleted', 'この顧客は学生に移行済みのため削除できません',
  'Ce client est devenu élève et ne peut pas être supprimé', 'Este cliente ya es estudiante y no se puede eliminar',
  'Клиент уже стал студентом и не может быть удалён', 'Este cliente já se tornou aluno e não pode ser excluído',
  'Dieser Kunde ist bereits Schüler und kann nicht gelöscht werden')
add('无权领取该客户', 'You cannot claim this customer', 'この顧客を担当として引き受ける権限がありません',
  'Vous ne pouvez pas prendre en charge ce client', 'No puede asignarse este cliente', 'Нет прав на принятие клиента',
  'Você não pode assumir este cliente', 'Keine Berechtigung zur Übernahme dieses Kunden')
add('该客户已被他人领取', 'This customer has already been claimed by someone else', 'この顧客は既に他の担当者が引き受けています',
  'Ce client est déjà pris en charge par une autre personne', 'Otra persona ya se ha asignado este cliente',
  'Клиент уже принят другим сотрудником', 'Este cliente já foi assumido por outra pessoa', 'Dieser Kunde wurde bereits von jemand anderem übernommen')
add('负责人不存在或已停用', 'The owner does not exist or is inactive', '担当者が存在しないか無効になっています',
  'Le responsable est introuvable ou inactif', 'El responsable no existe o está inactivo', 'Ответственный не существует или отключён',
  'O responsável não existe ou está inativo', 'Verantwortlicher nicht vorhanden oder deaktiviert')
add('只能删除自己的跟进记录', 'You can only delete your own follow-up records', '自分の対応履歴のみ削除できます',
  'Vous pouvez supprimer uniquement vos propres suivis', 'Solo puede eliminar sus propios seguimientos', 'Можно удалять только свои записи контактов',
  'Você só pode excluir seus próprios acompanhamentos', 'Sie können nur eigene Kontakteinträge löschen')
add('跟进记录超过 24 小时，不能删除', 'Follow-up records older than 24 hours cannot be deleted', '24時間を過ぎた対応履歴は削除できません',
  'Les suivis de plus de 24 heures ne peuvent pas être supprimés', 'No se pueden eliminar seguimientos de más de 24 horas',
  'Записи контактов старше 24 часов нельзя удалять', 'Acompanhamentos com mais de 24 horas não podem ser excluídos',
  'Kontakteinträge können nach 24 Stunden nicht mehr gelöscht werden')
add('今日工作最多 20000 字', "Today's work description is limited to 20,000 characters", '本日の業務内容は20000文字以内にしてください',
  'Le travail du jour est limité à 20 000 caractères', 'El trabajo de hoy admite hasta 20 000 caracteres',
  'Описание работы за сегодня ограничено 20 000 символами', 'O trabalho de hoje deve ter no máximo 20.000 caracteres',
  'Die heutige Arbeitsbeschreibung darf höchstens 20.000 Zeichen enthalten')
add('不能填写未来日期的日报', 'Daily reports cannot be dated in the future', '未来の日付の日報は作成できません',
  'Un rapport quotidien ne peut pas être daté dans le futur', 'No se pueden registrar informes diarios con fechas futuras',
  'Нельзя составить ежедневный отчёт на будущую дату', 'Não é possível registrar relatórios diários com datas futuras',
  'Tagesberichte können nicht für zukünftige Daten erstellt werden')
add('只能补写 30 天内的日报', 'Daily reports can only be backfilled within 30 days', '日報の遡及入力は過去30日以内に限ります',
  'Les rapports peuvent être complétés rétroactivement sur 30 jours seulement', 'Solo se pueden completar informes de los últimos 30 días',
  'Можно дополнять отчёты только за последние 30 дней', 'Só é possível preencher relatórios dos últimos 30 dias',
  'Tagesberichte können nur für die letzten 30 Tage nachgetragen werden')
add('无权查看其他校区的日报', 'You cannot view daily reports from other campuses', '他校舎の日報を閲覧する権限がありません',
  'Vous ne pouvez pas consulter les rapports des autres sites', 'No puede ver informes diarios de otras sedes',
  'Нет прав на просмотр отчётов других филиалов', 'Você não pode visualizar relatórios de outras unidades',
  'Keine Berechtigung zum Anzeigen von Tagesberichten anderer Standorte')
add('返点比例应在 0~100% 之间', 'The commission rate must be between 0 and 100%', '紹介手数料率は0〜100%で指定してください',
  'Le taux de commission doit être compris entre 0 et 100 %', 'La comisión debe estar entre el 0 y el 100 %',
  'Ставка комиссии должна быть от 0 до 100%', 'A comissão deve estar entre 0 e 100%', 'Der Provisionssatz muss zwischen 0 und 100 % liegen')
add('跟进时间不能晚于现在', 'The follow-up time cannot be in the future', '対応日時は現在より後に設定できません',
  'La date du suivi ne peut pas être dans le futur', 'La fecha del seguimiento no puede ser futura',
  'Время контакта не может быть в будущем', 'O acompanhamento não pode ter data futura', 'Der Kontaktzeitpunkt darf nicht in der Zukunft liegen')
add('开始日期不能晚于结束日期', 'The start date cannot be after the end date', '開始日は終了日以前にしてください',
  'La date de début ne peut pas être postérieure à la date de fin', 'La fecha de inicio no puede ser posterior a la de fin',
  'Дата начала не может быть позже даты окончания', 'A data inicial não pode ser posterior à final', 'Das Startdatum darf nicht nach dem Enddatum liegen')
add('统计区间不能超过一年', 'The reporting period cannot exceed one year', '集計期間は1年以内にしてください',
  'La période statistique ne peut pas dépasser un an', 'El período estadístico no puede superar un año',
  'Период статистики не может превышать один год', 'O período estatístico não pode exceder um ano', 'Der Auswertungszeitraum darf ein Jahr nicht überschreiten')
add('日期格式应为 YYYY-MM-DD', 'The date format must be YYYY-MM-DD', '日付はYYYY-MM-DD形式で入力してください',
  'La date doit être au format YYYY-MM-DD', 'La fecha debe tener el formato YYYY-MM-DD', 'Формат даты: YYYY-MM-DD',
  'A data deve estar no formato YYYY-MM-DD', 'Das Datumsformat muss YYYY-MM-DD sein')
add('只能修改自己名下的客户', 'You can only edit customers assigned to you', '自分が担当する顧客のみ編集できます',
  'Vous pouvez modifier uniquement les clients qui vous sont affectés', 'Solo puede editar los clientes que tiene asignados',
  'Можно изменять только закреплённых за вами клиентов', 'Você só pode editar clientes atribuídos a você', 'Sie können nur Ihnen zugewiesene Kunden bearbeiten')

function invalid(source: string, ...texts: Texts) {
  add(`${source}无效`, ...texts.map((text, i) => [
    `Invalid ${text}`, `${text}が無効です`, `${text} invalide`, `${text} no válido`,
    `Недопустимое значение: ${text}`, `${text} inválido`, `${text} ungültig`,
  ][i]!) as Texts)
}
invalid('缴费方式', 'payment method', '支払方法', 'Mode de paiement', 'Método de pago', 'способ оплаты', 'Método de pagamento', 'Zahlungsart')
invalid('缴费类别', 'payment category', '入金区分', 'Type de paiement', 'Tipo de pago', 'категория оплаты', 'Tipo de pagamento', 'Zahlungskategorie')
invalid('课程类型', 'course type', '講座種別', 'Type de cours', 'Tipo de curso', 'тип курса', 'Tipo de curso', 'Kurstyp')
invalid('优惠原因', 'discount reason', '割引理由', 'Motif de remise', 'Motivo del descuento', 'причина скидки', 'Motivo do desconto', 'Rabattgrund')
invalid('追加的单期课程', 'additional single-term course', '追加する単期講座', 'Cours supplémentaire', 'Curso adicional',
  'дополнительный разовый курс', 'Curso adicional', 'Zusätzlicher Einzelkurs')
invalid('退费方式', 'refund method', '返金方法', 'Mode de remboursement', 'Método de reembolso', 'способ возврата',
  'Método de reembolso', 'Erstattungsart')
invalid('状态', 'status', '状態', 'Statut', 'Estado', 'статус', 'Status', 'Status')
invalid('考试类型', 'exam type', '試験種別', "Type d’examen", 'Tipo de examen', 'тип экзамена', 'Tipo de exame', 'Prüfungstyp')

add('缴费金额须大于 0', 'The payment amount must be greater than 0', '入金額は0より大きくしてください',
  'Le paiement doit être supérieur à 0', 'El importe del pago debe ser mayor que 0', 'Сумма оплаты должна быть больше 0',
  'O valor do pagamento deve ser maior que 0', 'Der Zahlbetrag muss größer als 0 sein')
add('金额须为整数', 'The amount must be an integer', '金額は整数で入力してください', 'Le montant doit être un entier',
  'El importe debe ser un número entero', 'Сумма должна быть целым числом', 'O valor deve ser inteiro', 'Der Betrag muss eine ganze Zahl sein')
add('价格不能为负', 'The price cannot be negative', '価格は0以上にしてください', 'Le prix ne peut pas être négatif',
  'El precio no puede ser negativo', 'Цена не может быть отрицательной', 'O preço não pode ser negativo', 'Der Preis darf nicht negativ sein')
add('价格须为整数', 'The price must be an integer', '価格は整数で入力してください', 'Le prix doit être un entier',
  'El precio debe ser un número entero', 'Цена должна быть целым числом', 'O preço deve ser inteiro', 'Der Preis muss eine ganze Zahl sein')
add('套餐只能包含有效的单期课程', 'Packages may only contain active single-term courses', 'プランには有効な単期講座のみ含められます',
  'Les forfaits ne peuvent contenir que des cours unitaires actifs', 'Los paquetes solo pueden incluir cursos individuales activos',
  'Пакеты могут содержать только действующие разовые курсы', 'Pacotes só podem incluir cursos individuais ativos',
  'Pakete dürfen nur aktive Einzelkurse enthalten')
add('不能修改课程类型', 'The course type cannot be changed', '講座種別は変更できません', 'Le type de cours ne peut pas être modifié',
  'No se puede cambiar el tipo de curso', 'Тип курса нельзя изменить', 'Não é possível alterar o tipo de curso', 'Der Kurstyp kann nicht geändert werden')
add('无权操作该订单', 'You cannot modify this order', 'この申込を操作する権限がありません', 'Vous ne pouvez pas modifier cette commande',
  'No puede modificar este pedido', 'Нет прав на изменение заказа', 'Você não pode modificar este pedido', 'Keine Berechtigung zum Bearbeiten dieses Auftrags')
add('只能删除当天登记的缴费记录', 'Only payment records entered today can be deleted', '当日登録した入金記録のみ削除できます',
  'Seuls les paiements enregistrés aujourd’hui peuvent être supprimés', 'Solo se pueden eliminar pagos registrados hoy',
  'Можно удалять только оплаты, зарегистрированные сегодня', 'Só é possível excluir pagamentos registrados hoje',
  'Nur heute erfasste Zahlungen können gelöscht werden')
add('删除后已收金额将少于已退金额，无法删除', 'Deletion would leave receipts below refunds', '削除すると入金済額が返金済額を下回るため削除できません',
  'Suppression impossible : les encaissements seraient inférieurs aux remboursements',
  'No se puede eliminar: los cobros quedarían por debajo de los reembolsos', 'Удаление приведёт к превышению возвратов над оплатами',
  'Não é possível excluir: os recebimentos ficariam abaixo dos reembolsos', 'Löschen würde die Einnahmen unter die Erstattungen senken')
add('优惠金额不能为负', 'The discount cannot be negative', '割引額は0以上にしてください', 'La remise ne peut pas être négative',
  'El descuento no puede ser negativo', 'Скидка не может быть отрицательной', 'O desconto não pode ser negativo', 'Der Rabatt darf nicht negativ sein')
add('优惠金额须为整数', 'The discount must be an integer', '割引額は整数で入力してください', 'La remise doit être un entier',
  'El descuento debe ser un número entero', 'Скидка должна быть целым числом', 'O desconto deve ser inteiro', 'Der Rabatt muss eine ganze Zahl sein')
add('无权为该学员下单', 'You cannot place an order for this student', 'この学生の申込を登録する権限がありません',
  'Vous ne pouvez pas passer de commande pour cet élève', 'No puede crear pedidos para este estudiante', 'Нет прав на создание заказа для этого студента',
  'Você não pode criar pedidos para este aluno', 'Keine Berechtigung zum Anlegen eines Auftrags für diesen Schüler')
add('该套餐已停用', 'This package is inactive', 'このプランは無効になっています', 'Ce forfait est désactivé', 'Este paquete está inactivo',
  'Этот пакет отключён', 'Este pacote está inativo', 'Dieses Paket ist deaktiviert')
add('选择 VIP 时请填写 VIP 课时（大于 0）', 'For VIP, enter lesson hours greater than 0', '個別指導を選ぶ場合は0より大きい受講時間を入力してください',
  'Pour VIP, indiquez un nombre d’heures supérieur à 0', 'Para VIP, introduzca horas de clase mayores que 0',
  'Для VIP укажите количество часов больше 0', 'Para VIP, informe horas de aula maiores que 0', 'Für VIP bitte eine Stundenzahl größer als 0 eingeben')
add('选择 VIP 时请填写 VIP 课程内容', 'For VIP, enter the lesson content', '個別指導を選ぶ場合は授業内容を入力してください',
  'Pour VIP, indiquez le contenu du cours', 'Para VIP, introduzca el contenido de la clase', 'Для VIP укажите содержание занятий',
  'Para VIP, informe o conteúdo das aulas', 'Für VIP bitte den Unterrichtsinhalt eingeben')
add('有优惠金额时请选择优惠原因', 'Select a reason when applying a discount', '割引額を入力した場合は割引理由を選択してください',
  'Sélectionnez un motif pour toute remise', 'Seleccione un motivo al aplicar un descuento', 'При скидке выберите её причину',
  'Selecione um motivo ao aplicar um desconto', 'Bei einem Rabatt bitte einen Grund auswählen')
add('优惠金额不能超过应收金额', 'The discount cannot exceed the amount due', '割引額は請求額以下にしてください',
  'La remise ne peut pas dépasser le montant dû', 'El descuento no puede superar el importe pendiente', 'Скидка не может превышать сумму к оплате',
  'O desconto não pode exceder o valor devido', 'Der Rabatt darf den fälligen Betrag nicht überschreiten')
add('销售顾问工号不存在', 'Sales adviser staff ID not found', '営業担当者の職員番号が見つかりません', 'Matricule du conseiller commercial introuvable',
  'No se encuentra el número del asesor comercial', 'Табельный номер консультанта не найден', 'Matrícula do consultor comercial não encontrada',
  'Personalnummer der Vertriebsberatung nicht gefunden')
add('无权查看该订单', 'You cannot view this order', 'この申込を閲覧する権限がありません', 'Vous ne pouvez pas consulter cette commande',
  'No puede ver este pedido', 'Нет прав на просмотр заказа', 'Você não pode visualizar este pedido', 'Keine Berechtigung zum Anzeigen dieses Auftrags')
add('订单已作废', 'The order has been voided', 'この申込は無効化されています', 'La commande a été annulée', 'El pedido está anulado',
  'Заказ аннулирован', 'O pedido foi anulado', 'Der Auftrag wurde storniert')
add('订单已有缴费记录，不能作废（请走退费流程）', 'The order has payments and cannot be voided. Use the refund process',
  '入金記録があるため無効化できません。返金手続きを行ってください', 'La commande comporte des paiements. Utilisez la procédure de remboursement',
  'El pedido tiene pagos y no se puede anular. Use el proceso de reembolso', 'Заказ оплачен и не может быть аннулирован. Оформите возврат',
  'O pedido tem pagamentos e não pode ser anulado. Use o processo de reembolso', 'Der Auftrag enthält Zahlungen. Bitte das Erstattungsverfahren nutzen')
add('该订单的 VIP 课时已有排课，请先取消排课', 'VIP lessons for this order are scheduled. Cancel them first',
  'この申込の個別指導は時間割に登録済みです。先に授業を取り消してください', 'Des séances VIP sont planifiées. Annulez-les d’abord',
  'Hay sesiones VIP programadas para este pedido. Cancélelas primero', 'По заказу запланированы занятия VIP. Сначала отмените их',
  'Há aulas VIP agendadas neste pedido. Cancele-as primeiro', 'VIP-Termine für diesen Auftrag sind geplant. Bitte zuerst absagen')
add('订单已作废，不能登记缴费', 'Payments cannot be recorded for a voided order', '無効化された申込には入金を登録できません',
  'Aucun paiement ne peut être enregistré pour une commande annulée', 'No se pueden registrar pagos para un pedido anulado',
  'Нельзя регистрировать оплату аннулированного заказа', 'Não é possível registrar pagamentos em um pedido anulado',
  'Für einen stornierten Auftrag können keine Zahlungen erfasst werden')
add('退费金额须大于 0', 'The refund must be greater than 0', '返金額は0より大きくしてください', 'Le remboursement doit être supérieur à 0',
  'El reembolso debe ser mayor que 0', 'Сумма возврата должна быть больше 0', 'O reembolso deve ser maior que 0', 'Die Erstattung muss größer als 0 sein')
add('累计退费不能超过已收金额（最多还可退 {0}）', 'Total refunds cannot exceed receipts (remaining refundable amount: {0})',
  '返金総額は入金済額以下にしてください（返金可能な残額：{0}）', 'Les remboursements ne peuvent dépasser les encaissements (reste remboursable : {0})',
  'Los reembolsos no pueden superar los cobros (importe aún reembolsable: {0})', 'Возвраты не могут превышать оплаты (доступно к возврату: {0})',
  'Os reembolsos não podem exceder os recebimentos (saldo reembolsável: {0})', 'Erstattungen dürfen die Einnahmen nicht übersteigen (noch erstattbar: {0})')

add('无权查看其他校区的班课', 'You cannot view group classes at other campuses', '他校舎の集団授業クラスを閲覧する権限がありません',
  'Vous ne pouvez pas consulter les classes des autres sites', 'No puede ver clases grupales de otras sedes', 'Нет прав на просмотр групп других филиалов',
  'Você não pode visualizar turmas de outras unidades', 'Keine Berechtigung zum Anzeigen von Gruppenkursen anderer Standorte')
add('只能查看自己任课的班课', 'You can only view group classes you teach', '自分が担当する集団授業クラスのみ閲覧できます',
  'Vous pouvez consulter uniquement les classes où vous enseignez', 'Solo puede ver las clases grupales que imparte',
  'Можно просматривать только группы, в которых вы преподаёте', 'Você só pode visualizar turmas em que leciona',
  'Sie können nur Gruppenkurse anzeigen, die Sie unterrichten')
add('默认教室不属于所选校区', 'The default classroom is not at the selected campus', '既定の教室は選択した校舎に属していません',
  'La salle par défaut n’appartient pas au site choisi', 'El aula predeterminada no pertenece a la sede seleccionada',
  'Аудитория по умолчанию не относится к выбранному филиалу', 'A sala padrão não pertence à unidade selecionada',
  'Der Standardraum gehört nicht zum gewählten Standort')
add('该班还有 {0} 节未上的课次，请先取消后再删除', 'This class has {0} upcoming lessons. Cancel them before deleting',
  'このクラスには未実施の授業が{0}件あります。先に取り消してから削除してください', 'Cette classe a encore {0} séances à venir. Annulez-les avant de la supprimer',
  'Esta clase tiene {0} sesiones pendientes. Cancélelas antes de eliminarla', 'У группы осталось {0} предстоящих занятий. Отмените их перед удалением',
  'Esta turma tem {0} aulas pendentes. Cancele-as antes de excluir', 'Dieser Kurs hat noch {0} ausstehende Termine. Vor dem Löschen absagen')
add('班课不存在或未删除', 'The group class does not exist or is not deleted', '集団授業クラスが存在しないか削除されていません',
  'La classe est introuvable ou n’est pas supprimée', 'La clase grupal no existe o no está eliminada', 'Группа не существует или не удалена',
  'A turma não existe ou não foi excluída', 'Gruppenkurs nicht vorhanden oder nicht gelöscht')
add('该学员不在班级中', 'This student is not in the class', 'この学生はクラスに在籍していません', 'Cet élève n’est pas dans la classe',
  'Este estudiante no pertenece a la clase', 'Студент не состоит в группе', 'Este aluno não está na turma', 'Dieser Schüler ist nicht in der Klasse')
add('该课次已确认', 'This lesson is already confirmed', 'この授業は確定済みです', 'Cette séance est déjà confirmée', 'Esta sesión ya está confirmada',
  'Занятие уже подтверждено', 'Esta aula já foi confirmada', 'Dieser Unterrichtstermin ist bereits bestätigt')
add('该课次已取消', 'This lesson has been cancelled', 'この授業は取り消されています', 'Cette séance a été annulée', 'Esta sesión se ha cancelado',
  'Занятие отменено', 'Esta aula foi cancelada', 'Dieser Unterrichtstermin wurde abgesagt')
add('课程尚未开始，不能确认', 'The lesson has not started and cannot be confirmed', '授業開始前のため確認できません',
  'La séance n’a pas commencé et ne peut pas être confirmée', 'La sesión aún no ha comenzado y no se puede confirmar',
  'Занятие ещё не началось, подтверждение невозможно', 'A aula ainda não começou e não pode ser confirmada',
  'Der Unterricht hat noch nicht begonnen und kann nicht bestätigt werden')
add('课次状态已变化，请刷新', 'The lesson status has changed. Refresh the page', '授業の状態が変わりました。画面を更新してください',
  'Le statut de la séance a changé. Actualisez la page', 'El estado de la sesión ha cambiado. Actualice la página',
  'Статус занятия изменился. Обновите страницу', 'O status da aula mudou. Atualize a página',
  'Der Terminstatus hat sich geändert. Bitte die Seite aktualisieren')
add('单节课时不能超过 12h', 'A lesson cannot exceed 12 hours', '1回の授業は12時間以内にしてください',
  'Une séance ne peut pas dépasser 12 heures', 'Una sesión no puede superar las 12 horas', 'Занятие не может превышать 12 часов',
  'Uma aula não pode exceder 12 horas', 'Ein Unterrichtstermin darf 12 Stunden nicht überschreiten')
add('课时不能为负', 'Lesson hours cannot be negative', '授業時間は0以上にしてください', 'Les heures de cours ne peuvent pas être négatives',
  'Las horas de clase no pueden ser negativas', 'Часы занятий не могут быть отрицательными', 'As horas de aula não podem ser negativas',
  'Unterrichtsstunden dürfen nicht negativ sein')
add('该班课已结课，不能再排课', 'This group class has ended and cannot be scheduled', 'このクラスは終了しているため授業を追加できません',
  'Cette classe est terminée et ne peut plus être planifiée', 'Esta clase grupal ha finalizado y no admite más sesiones',
  'Группа завершила обучение, планирование занятий невозможно', 'Esta turma foi encerrada e não aceita novas aulas',
  'Dieser Gruppenkurs ist abgeschlossen. Weitere Termine können nicht geplant werden')
add('您不是该 VIP 学生的任课老师', 'You are not this VIP student’s assigned teacher', 'この個別指導の学生の担当講師ではありません',
  'Vous n’êtes pas l’enseignant attitré de cet élève VIP', 'No es el docente asignado a este estudiante VIP',
  'Вы не назначенный преподаватель этого студента VIP', 'Você não é o professor responsável por este aluno VIP',
  'Sie sind nicht die zuständige Lehrkraft dieses VIP-Schülers')
add('VIP 课时必须大于 0', 'VIP lesson hours must be greater than 0', '個別指導の授業時間は0より大きくしてください',
  'Les heures VIP doivent être supérieures à 0', 'Las horas VIP deben ser mayores que 0', 'Часы VIP должны быть больше 0',
  'As horas VIP devem ser maiores que 0', 'VIP-Stunden müssen größer als 0 sein')
add('教室不存在或已停用', 'The classroom does not exist or is inactive', '教室が存在しないか利用停止中です',
  'La salle est introuvable ou désactivée', 'El aula no existe o está inactiva', 'Аудитория не существует или отключена',
  'A sala não existe ou está inativa', 'Raum nicht vorhanden oder deaktiviert')
add('所选教室不属于该校区', 'The selected classroom is not at this campus', '選択した教室はこの校舎に属していません',
  'La salle choisie n’appartient pas à ce site', 'El aula seleccionada no pertenece a esta sede', 'Выбранная аудитория не относится к этому филиалу',
  'A sala selecionada não pertence a esta unidade', 'Der gewählte Raum gehört nicht zu diesem Standort')
add('教室「{0}」不可用于 VIP 课', 'Classroom “{0}” cannot be used for VIP lessons', '教室「{0}」は個別指導には利用できません',
  'La salle « {0} » ne peut pas accueillir de cours VIP', 'El aula «{0}» no admite clases VIP', 'Аудитория «{0}» недоступна для занятий VIP',
  'A sala “{0}” não pode ser usada para aulas VIP', 'Raum „{0}“ kann nicht für VIP-Unterricht genutzt werden')
add('教师只能为自己安排课次', 'Teachers can only schedule lessons for themselves', '講師は自分の授業のみ登録できます',
  'Les enseignants ne peuvent planifier que leurs propres séances', 'Los docentes solo pueden programar sus propias sesiones',
  'Преподаватели могут планировать занятия только для себя', 'Professores só podem agendar suas próprias aulas',
  'Lehrkräfte können nur eigene Unterrichtstermine planen')
add('开始日期格式应为 YYYY-MM-DD', 'The start date must use YYYY-MM-DD', '開始日はYYYY-MM-DD形式で入力してください',
  'La date de début doit être au format YYYY-MM-DD', 'La fecha de inicio debe tener el formato YYYY-MM-DD', 'Формат даты начала: YYYY-MM-DD',
  'A data inicial deve estar no formato YYYY-MM-DD', 'Das Startdatum muss das Format YYYY-MM-DD haben')
add('结束日期格式应为 YYYY-MM-DD', 'The end date must use YYYY-MM-DD', '終了日はYYYY-MM-DD形式で入力してください',
  'La date de fin doit être au format YYYY-MM-DD', 'La fecha de fin debe tener el formato YYYY-MM-DD', 'Формат даты окончания: YYYY-MM-DD',
  'A data final deve estar no formato YYYY-MM-DD', 'Das Enddatum muss das Format YYYY-MM-DD haben')
add('请至少选择一个星期', 'Select at least one weekday', '曜日を1つ以上選択してください', 'Sélectionnez au moins un jour de la semaine',
  'Seleccione al menos un día de la semana', 'Выберите хотя бы один день недели', 'Selecione pelo menos um dia da semana',
  'Bitte mindestens einen Wochentag auswählen')
add('开始时刻格式应为 HH:mm', 'The start time must use HH:mm', '開始時刻はHH:mm形式で入力してください',
  'L’heure de début doit être au format HH:mm', 'La hora de inicio debe tener el formato HH:mm', 'Формат времени начала: HH:mm',
  'O horário inicial deve estar no formato HH:mm', 'Die Startzeit muss das Format HH:mm haben')
add('结束时刻格式应为 HH:mm', 'The end time must use HH:mm', '終了時刻はHH:mm形式で入力してください',
  'L’heure de fin doit être au format HH:mm', 'La hora de fin debe tener el formato HH:mm', 'Формат времени окончания: HH:mm',
  'O horário final deve estar no formato HH:mm', 'Die Endzeit muss das Format HH:mm haben')
add('结束日期不能早于开始日期', 'The end date cannot be before the start date', '終了日は開始日以降にしてください',
  'La date de fin ne peut pas précéder la date de début', 'La fecha de fin no puede ser anterior a la de inicio',
  'Дата окончания не может быть раньше даты начала', 'A data final não pode ser anterior à inicial', 'Das Enddatum darf nicht vor dem Startdatum liegen')
add('结束时刻必须晚于开始时刻', 'The end time must be after the start time', '終了時刻は開始時刻より後にしてください',
  'L’heure de fin doit être postérieure à l’heure de début', 'La hora de fin debe ser posterior a la de inicio',
  'Время окончания должно быть позже времени начала', 'O horário final deve ser posterior ao inicial', 'Die Endzeit muss nach der Startzeit liegen')
add('所选日期区间内没有符合星期条件的日期', 'No dates in the selected range match the weekdays', '選択した期間に指定の曜日に該当する日がありません',
  'Aucune date de la période ne correspond aux jours choisis', 'No hay fechas en el intervalo que coincidan con los días seleccionados',
  'В выбранном периоде нет дат с указанными днями недели', 'Nenhuma data no período corresponde aos dias selecionados',
  'Im gewählten Zeitraum gibt es keine passenden Wochentage')
add('一次最多生成 {0} 节课次（当前 {1} 节），请缩短日期区间', 'At most {0} lessons can be generated at once (currently {1}). Shorten the date range',
  '一度に作成できる授業は{0}件までです（現在{1}件）。期間を短くしてください',
  'Limite de {0} séances par génération ({1} actuellement). Réduisez la période',
  'Se pueden generar hasta {0} sesiones a la vez (actualmente {1}). Reduzca el intervalo',
  'Можно создать не более {0} занятий за раз (сейчас {1}). Сократите период',
  'É possível gerar até {0} aulas por vez (atualmente {1}). Reduza o período',
  'Maximal {0} Termine auf einmal (aktuell {1}). Bitte den Zeitraum verkürzen')
add('请提供开始日期 from', 'Provide the start date (from)', '開始日（from）を指定してください', 'Indiquez la date de début (from)',
  'Indique la fecha de inicio (from)', 'Укажите дату начала (from)', 'Informe a data inicial (from)', 'Bitte das Startdatum (from) angeben')
add('请提供结束日期 to', 'Provide the end date (to)', '終了日（to）を指定してください', 'Indiquez la date de fin (to)',
  'Indique la fecha de fin (to)', 'Укажите дату окончания (to)', 'Informe a data final (to)', 'Bitte das Enddatum (to) angeben')
add('结束日期必须晚于开始日期', 'The end date must be after the start date', '終了日は開始日より後にしてください',
  'La date de fin doit être postérieure à la date de début', 'La fecha de fin debe ser posterior a la de inicio',
  'Дата окончания должна быть позже даты начала', 'A data final deve ser posterior à inicial', 'Das Enddatum muss nach dem Startdatum liegen')
add('查询跨度不能超过 62 天', 'The query range cannot exceed 62 days', '検索期間は62日以内にしてください',
  'La période de recherche ne peut pas dépasser 62 jours', 'El intervalo de consulta no puede superar 62 días',
  'Период запроса не может превышать 62 дня', 'O período de consulta não pode exceder 62 dias', 'Der Abfragezeitraum darf 62 Tage nicht überschreiten')
add('时间冲突', 'Scheduling conflict', '時間が重複しています', 'Conflit horaire', 'Conflicto de horario', 'Конфликт времени', 'Conflito de horário', 'Zeitkonflikt')
add('有 {0} 个日期存在时间冲突', 'Scheduling conflicts on {0} dates', '{0}件の日付で時間が重複しています', 'Conflits horaires sur {0} dates',
  'Conflictos de horario en {0} fechas', 'Конфликты времени на {0} датах', 'Conflitos de horário em {0} datas', 'Zeitkonflikte an {0} Tagen')
add('全部日期都有冲突，没有可创建的课次', 'All dates have conflicts; no lessons can be created', 'すべての日付で時間が重複しているため授業を作成できません',
  'Toutes les dates présentent des conflits ; aucune séance ne peut être créée', 'Todas las fechas tienen conflictos; no se pueden crear sesiones',
  'Конфликты на всех датах; создать занятия невозможно', 'Todas as datas têm conflitos; não é possível criar aulas',
  'Alle Daten haben Konflikte; es können keine Termine angelegt werden')
add('标题不能为空', 'The title cannot be empty', '件名を入力してください', 'Le titre ne peut pas être vide', 'El título no puede estar vacío',
  'Заголовок не может быть пустым', 'O título não pode estar vazio', 'Der Titel darf nicht leer sein')
add('教师只能把课次安排给自己', 'Teachers can only assign lessons to themselves', '講師は自分を担当とする授業のみ登録できます',
  'Les enseignants ne peuvent affecter les séances qu’à eux-mêmes', 'Los docentes solo pueden asignarse sesiones a sí mismos',
  'Преподаватели могут назначать занятия только себе', 'Professores só podem atribuir aulas a si mesmos',
  'Lehrkräfte können Unterrichtstermine nur sich selbst zuweisen')
add('只能修改自己的课次', 'You can only edit your own lessons', '自分の授業のみ編集できます', 'Vous pouvez modifier uniquement vos séances',
  'Solo puede editar sus propias sesiones', 'Можно изменять только свои занятия', 'Você só pode editar suas próprias aulas',
  'Sie können nur eigene Termine bearbeiten')
add('已取消的课次不能修改', 'Cancelled lessons cannot be edited', '取り消された授業は編集できません', 'Les séances annulées ne peuvent pas être modifiées',
  'No se pueden editar sesiones canceladas', 'Отменённые занятия нельзя изменять', 'Aulas canceladas não podem ser editadas',
  'Abgesagte Termine können nicht bearbeitet werden')
add('已确认的课次只能修改备注', 'Only notes can be edited for confirmed lessons', '確定済みの授業は備考のみ編集できます',
  'Seules les notes des séances confirmées peuvent être modifiées', 'Solo se pueden editar las notas de sesiones confirmadas',
  'У подтверждённых занятий можно менять только примечания', 'Só é possível editar observações de aulas confirmadas',
  'Bei bestätigten Terminen können nur Anmerkungen bearbeitet werden')
add('修改已确认 VIP 课次的课时需要「删除已确认的 VIP 课次」权限',
  'Editing hours of confirmed VIP lessons requires the Delete confirmed VIP lessons permission',
  '確定済みのVIP授業の時間変更には「確定済みのVIP授業を削除」の権限が必要です',
  'Modifier les heures VIP confirmées nécessite le droit Supprimer les séances VIP confirmées',
  'Editar horas VIP confirmadas requiere el permiso Eliminar sesiones VIP confirmadas',
  'Для изменения часов подтверждённых занятий VIP нужно право удаления подтверждённых занятий VIP',
  'Editar horas VIP confirmadas exige a permissão Excluir aulas VIP confirmadas',
  'Zum Ändern bestätigter VIP-Stunden ist das Recht Bestätigte VIP-Termine löschen erforderlich')
add('批量修改只能修改时刻，不能修改日期（请选择「仅本次」）', 'Bulk editing can only change times. To change the date, select This lesson only',
  '一括編集では時刻のみ変更できます。日付を変える場合は「今回のみ」を選択してください',
  'La modification groupée porte uniquement sur les heures. Pour la date, choisissez Cette séance uniquement',
  'La edición en lote solo cambia horas. Para cambiar la fecha, seleccione Solo esta sesión',
  'Массово можно менять только время. Для даты выберите «Только это занятие»',
  'A edição em lote só altera horários. Para alterar a data, selecione Somente esta aula',
  'Bei Sammeländerungen sind nur Uhrzeiten änderbar. Für das Datum bitte Nur diesen Termin wählen')
add('有 {0} 节课次存在时间冲突', '{0} lessons have scheduling conflicts', '{0}件の授業で時間が重複しています',
  '{0} séances présentent un conflit horaire', '{0} sesiones tienen conflictos de horario', 'У {0} занятий есть конфликты времени',
  '{0} aulas têm conflitos de horário', '{0} Unterrichtstermine haben Zeitkonflikte')
add('只能取消自己的课次', 'You can only cancel your own lessons', '自分の授業のみ取り消せます', 'Vous pouvez annuler uniquement vos séances',
  'Solo puede cancelar sus propias sesiones', 'Можно отменять только свои занятия', 'Você só pode cancelar suas próprias aulas',
  'Sie können nur eigene Termine absagen')
add('删除已确认的 VIP 课次需要相应权限', 'Deleting confirmed VIP lessons requires the relevant permission',
  '確定済みのVIP授業を削除するには対応する権限が必要です', 'La suppression de séances VIP confirmées nécessite le droit correspondant',
  'Eliminar sesiones VIP confirmadas requiere el permiso correspondiente', 'Для удаления подтверждённых занятий VIP нужны соответствующие права',
  'Excluir aulas VIP confirmadas exige a permissão correspondente', 'Zum Löschen bestätigter VIP-Termine ist die entsprechende Berechtigung erforderlich')
add('取消已确认的课次需要教务权限', 'Cancelling confirmed lessons requires academic administration permission',
  '確定済みの授業を取り消すには教務権限が必要です', 'L’annulation de séances confirmées nécessite les droits de gestion pédagogique',
  'Cancelar sesiones confirmadas requiere permisos de gestión académica', 'Для отмены подтверждённых занятий нужны права учебной администрации',
  'Cancelar aulas confirmadas exige permissão de gestão acadêmica',
  'Zum Absagen bestätigter Termine ist die Berechtigung der Unterrichtsverwaltung erforderlich')
add('课次状态已变化，请刷新后重试', 'The lesson status has changed. Refresh and try again', '授業の状態が変わりました。画面を更新して再度お試しください',
  'Le statut de la séance a changé. Actualisez puis réessayez', 'El estado de la sesión ha cambiado. Actualice y vuelva a intentarlo',
  'Статус занятия изменился. Обновите страницу и повторите', 'O status da aula mudou. Atualize e tente novamente',
  'Der Terminstatus hat sich geändert. Bitte aktualisieren und erneut versuchen')
add('只能确认自己的课次', 'You can only confirm your own lessons', '自分の授業のみ確認できます', 'Vous pouvez confirmer uniquement vos séances',
  'Solo puede confirmar sus propias sesiones', 'Можно подтверждать только свои занятия', 'Você só pode confirmar suas próprias aulas',
  'Sie können nur eigene Termine bestätigen')
add('已取消的课次不能确认', 'Cancelled lessons cannot be confirmed', '取り消された授業は確認できません', 'Les séances annulées ne peuvent pas être confirmées',
  'No se pueden confirmar sesiones canceladas', 'Отменённые занятия нельзя подтвердить', 'Aulas canceladas não podem ser confirmadas',
  'Abgesagte Termine können nicht bestätigt werden')
add('只能填写自己课次的课堂记录', 'You can only enter records for your own lessons', '自分の授業の授業記録のみ入力できます',
  'Vous pouvez saisir des comptes rendus uniquement pour vos séances', 'Solo puede registrar notas de sus propias sesiones',
  'Можно заполнять записи только для своих занятий', 'Você só pode registrar anotações das suas próprias aulas',
  'Sie können nur für eigene Termine Unterrichtsberichte erfassen')
add('已取消的课次不能填写课堂记录', 'Records cannot be entered for cancelled lessons', '取り消された授業には授業記録を入力できません',
  'Aucun compte rendu ne peut être saisi pour une séance annulée', 'No se pueden registrar notas para sesiones canceladas',
  'Для отменённых занятий нельзя заполнять записи', 'Não é possível registrar anotações de aulas canceladas',
  'Für abgesagte Termine können keine Unterrichtsberichte erfasst werden')
add('总课时必须大于 0', 'Total hours must be greater than 0', '総受講時間は0より大きくしてください', 'Le total d’heures doit être supérieur à 0',
  'El total de horas debe ser mayor que 0', 'Общее число часов должно быть больше 0', 'O total de horas deve ser maior que 0',
  'Die Gesamtstunden müssen größer als 0 sein')
add('请至少选择一位任课老师', 'Select at least one assigned teacher', '担当講師を1名以上選択してください', 'Sélectionnez au moins un enseignant',
  'Seleccione al menos un docente', 'Выберите хотя бы одного преподавателя', 'Selecione pelo menos um professor', 'Bitte mindestens eine Lehrkraft auswählen')
add('订单不属于该学员', 'The order does not belong to this student', 'この申込は対象の学生のものではありません',
  'La commande n’appartient pas à cet élève', 'El pedido no pertenece a este estudiante', 'Заказ не принадлежит этому студенту',
  'O pedido não pertence a este aluno', 'Der Auftrag gehört nicht zu diesem Schüler')
add('总课时不能小于已确认 + 待确认（{0}h）', 'Total hours cannot be less than confirmed plus pending hours ({0}h)',
  '総受講時間は確定済みと確定待ちの合計（{0}時間）以上にしてください', 'Le total ne peut être inférieur aux heures confirmées et en attente ({0}h)',
  'El total no puede ser menor que las horas confirmadas y pendientes ({0}h)', 'Общее число часов не может быть меньше подтверждённых и ожидающих ({0}ч)',
  'O total não pode ser menor que as horas confirmadas e pendentes ({0}h)',
  'Gesamtstunden dürfen bestätigte und ausstehende Stunden ({0}h) nicht unterschreiten')
add('该课时包还有 {0} 节未取消的课次，不能删除', 'This package has {0} uncancelled lessons and cannot be deleted',
  'このパックには未取消の授業が{0}件あるため削除できません', 'Ce forfait contient {0} séances non annulées et ne peut pas être supprimé',
  'Este paquete tiene {0} sesiones sin cancelar y no se puede eliminar', 'В пакете {0} неотменённых занятий, удаление невозможно',
  'Este pacote tem {0} aulas não canceladas e não pode ser excluído', 'Dieses Paket enthält {0} nicht abgesagte Termine und kann nicht gelöscht werden')
add('课时包不存在或未删除', 'The lesson package does not exist or is not deleted', '受講時間パックが存在しないか削除されていません',
  'Le forfait est introuvable ou n’est pas supprimé', 'El paquete no existe o no está eliminado', 'Пакет не существует или не удалён',
  'O pacote não existe ou não foi excluído', 'Stundenpaket nicht vorhanden oder nicht gelöscht')
add('课时账本异常（待确认 / 已确认出现负数），操作已回滚', 'Invalid hours ledger (negative pending or confirmed hours). Operation rolled back',
  '時間台帳に異常があります（確定待ち・確定済みが負の値）。操作を取り消しました',
  'Registre d’heures incohérent (heures en attente ou confirmées négatives). Opération annulée',
  'Registro de horas incoherente (horas pendientes o confirmadas negativas). Operación revertida',
  'Ошибка учёта часов (отрицательные ожидающие или подтверждённые часы). Операция отменена',
  'Registro de horas inconsistente (horas pendentes ou confirmadas negativas). Operação revertida',
  'Fehler im Stundenkonto (negative ausstehende oder bestätigte Stunden). Vorgang rückgängig gemacht')
add('剩余课时不足（{0}），操作已回滚', 'Insufficient remaining hours ({0}). Operation rolled back',
  '残り時間が不足しています（{0}）。操作を取り消しました', 'Solde d’heures insuffisant ({0}). Opération annulée',
  'Horas restantes insuficientes ({0}). Operación revertida', 'Недостаточно оставшихся часов ({0}). Операция отменена',
  'Horas restantes insuficientes ({0}). Operação revertida', 'Nicht genügend Reststunden ({0}). Vorgang rückgängig gemacht')
add('剩余课时不足：「{0}」剩余 {1}h，本次需要 {2}h', 'Insufficient hours: “{0}” has {1}h remaining; {2}h required',
  '残り時間が不足しています。「{0}」の残りは{1}時間、今回必要な時間は{2}時間です',
  'Heures insuffisantes : « {0} » dispose de {1}h ; {2}h nécessaires', 'Horas insuficientes: «{0}» tiene {1}h; se necesitan {2}h',
  'Недостаточно часов: у «{0}» осталось {1}ч, требуется {2}ч', 'Horas insuficientes: “{0}” tem {1}h; são necessárias {2}h',
  'Nicht genügend Stunden: „{0}“ hat noch {1}h; benötigt werden {2}h')
add('该 VIP 课时包已结业，不能再约课', 'This VIP package is completed; no further lessons can be booked',
  'この個別指導パックは受講終了のため新たに予約できません', 'Ce forfait VIP est terminé ; aucune nouvelle séance ne peut être réservée',
  'Este paquete VIP ha finalizado y no admite más reservas', 'Обучение по пакету VIP завершено, запись невозможна',
  'Este pacote VIP foi concluído e não aceita novas reservas', 'Dieses VIP-Paket ist abgeschlossen. Weitere Buchungen sind nicht möglich')
add('时间格式错误', 'Invalid time format', '時刻の形式が正しくありません', 'Format d’heure invalide', 'Formato de hora no válido',
  'Неверный формат времени', 'Formato de horário inválido', 'Ungültiges Zeitformat')
add('结束时间必须晚于开始时间', 'The end time must be after the start time', '終了日時は開始日時より後にしてください',
  'La fin doit être postérieure au début', 'La hora de fin debe ser posterior a la de inicio', 'Время окончания должно быть позже начала',
  'O horário final deve ser posterior ao inicial', 'Die Endzeit muss nach der Startzeit liegen')
add('单节课次不能超过 12 小时', 'A single lesson cannot exceed 12 hours', '1回の授業は12時間以内にしてください',
  'Une séance ne peut pas dépasser 12 heures', 'Una sesión no puede superar las 12 horas', 'Одно занятие не может превышать 12 часов',
  'Uma aula não pode exceder 12 horas', 'Ein Unterrichtstermin darf 12 Stunden nicht überschreiten')

add('只能管理本人任课班级的名单', 'You can only manage rosters of classes you teach', '自分が担当するクラスの名簿のみ管理できます',
  'Vous pouvez gérer uniquement les listes des classes où vous enseignez', 'Solo puede gestionar listas de las clases que imparte',
  'Можно управлять списками только своих групп', 'Você só pode gerenciar listas das turmas em que leciona',
  'Sie können nur Teilnehmerlisten eigener Klassen verwalten')
add('课次不存在或无权查看', 'The lesson does not exist or you cannot view it', '授業が存在しないか閲覧権限がありません',
  'La séance est introuvable ou inaccessible', 'La sesión no existe o no tiene permiso para verla', 'Занятие не существует или нет прав на просмотр',
  'A aula não existe ou você não pode visualizá-la', 'Termin nicht vorhanden oder keine Anzeigeberechtigung')
add('没有要保存的记录', 'There are no records to save', '保存する記録がありません', 'Aucun enregistrement à sauvegarder', 'No hay registros para guardar',
  'Нет записей для сохранения', 'Não há registros para salvar', 'Keine Einträge zum Speichern vorhanden')
add('课次不存在或无权操作', 'The lesson does not exist or you cannot modify it', '授業が存在しないか操作権限がありません',
  'La séance est introuvable ou vous ne pouvez pas la modifier', 'La sesión no existe o no tiene permiso para modificarla',
  'Занятие не существует или нет прав на изменение', 'A aula não existe ou você não pode modificá-la',
  'Termin nicht vorhanden oder keine Bearbeitungsberechtigung')
add('该课次已取消，不能点名', 'Attendance cannot be taken for a cancelled lesson', '取り消された授業では出欠を登録できません',
  'L’appel est impossible pour une séance annulée', 'No se puede pasar lista en una sesión cancelada', 'Нельзя отмечать посещаемость отменённого занятия',
  'Não é possível registrar presença em uma aula cancelada', 'Bei abgesagten Terminen kann keine Anwesenheit erfasst werden')
add('存在不属于该班级的学生，请先把学生加入班级名单', 'Some students are not in this class. Add them to the roster first',
  'クラスに所属していない学生がいます。先に名簿に追加してください', 'Certains élèves ne sont pas dans cette classe. Ajoutez-les d’abord à la liste',
  'Hay estudiantes que no pertenecen a la clase. Añádalos primero a la lista', 'Некоторые студенты не состоят в группе. Сначала добавьте их в список',
  'Alguns alunos não estão nesta turma. Adicione-os primeiro à lista',
  'Einige Schüler gehören nicht zur Klasse. Bitte zuerst zur Teilnehmerliste hinzufügen')
add('同名学员多于 1 人，请改用学号', 'Multiple students have this name. Use a student ID', '同姓同名の学生が複数います。学生番号で指定してください',
  'Plusieurs élèves portent ce nom. Utilisez le numéro d’élève', 'Hay varios estudiantes con este nombre. Use el número de estudiante',
  'Найдено несколько студентов с таким именем. Используйте номер студента', 'Há vários alunos com este nome. Use a matrícula',
  'Mehrere Schüler haben diesen Namen. Bitte die Schülernummer verwenden')
add('未找到该学号 / 姓名', 'Student ID or name not found', '該当する学生番号・氏名が見つかりません', 'Numéro ou nom d’élève introuvable',
  'No se encuentra el número o nombre del estudiante', 'Номер или имя студента не найдены', 'Matrícula ou nome do aluno não encontrado',
  'Schülernummer oder Name nicht gefunden')
add('该学生不在班级名单中', 'This student is not on the class roster', 'この学生はクラス名簿に登録されていません',
  'Cet élève ne figure pas sur la liste de la classe', 'Este estudiante no figura en la lista de la clase', 'Студент отсутствует в списке группы',
  'Este aluno não está na lista da turma', 'Dieser Schüler steht nicht auf der Teilnehmerliste')
add('仅文书管理员可查看回收站', 'Only document administrators can view the recycle bin', '書類管理者のみゴミ箱を閲覧できます',
  'Seuls les responsables des documents peuvent consulter la corbeille', 'Solo los administradores de documentos pueden ver la papelera',
  'Корзина доступна только администраторам документов', 'Somente administradores de documentos podem visualizar a lixeira',
  'Nur die Dokumentenverwaltung kann den Papierkorb anzeigen')
add('该申请已返还，不能再分配', 'This request has been returned and cannot be reassigned', 'この申請は返却済みのため再割当できません',
  'Cette demande a été rendue et ne peut plus être affectée', 'Esta solicitud ya se ha devuelto y no se puede reasignar',
  'Заявка возвращена и не может быть переназначена', 'Esta solicitação foi devolvida e não pode ser reatribuída',
  'Dieser Antrag wurde zurückgegeben und kann nicht neu zugewiesen werden')
add('只能返还分配给自己的文书', 'You can only return documents assigned to you', '自分に割り当てられた書類のみ返却できます',
  'Vous pouvez rendre uniquement les documents qui vous sont affectés', 'Solo puede devolver documentos que tenga asignados',
  'Можно возвращать только назначенные вам документы', 'Você só pode devolver documentos atribuídos a você',
  'Sie können nur Ihnen zugewiesene Dokumente zurückgeben')
add('该申请已返还', 'This request has already been returned', 'この申請は返却済みです', 'Cette demande a déjà été rendue',
  'Esta solicitud ya se ha devuelto', 'Заявка уже возвращена', 'Esta solicitação já foi devolvida', 'Dieser Antrag wurde bereits zurückgegeben')
add('请上传修改后的文件或填写修改意见', 'Upload the revised file or enter revision comments', '添削済みファイルをアップロードするか修正コメントを入力してください',
  'Téléversez le fichier corrigé ou saisissez vos commentaires', 'Suba el archivo corregido o introduzca comentarios de revisión',
  'Загрузите исправленный файл или укажите замечания', 'Envie o arquivo revisado ou informe comentários de revisão',
  'Bitte die korrigierte Datei hochladen oder Korrekturhinweise eingeben')
add('回收站中没有该记录', 'This record is not in the recycle bin', 'この記録はゴミ箱にありません', 'Cet enregistrement n’est pas dans la corbeille',
  'Este registro no está en la papelera', 'Этой записи нет в корзине', 'Este registro não está na lixeira', 'Dieser Eintrag ist nicht im Papierkorb')
add('时间格式应为 HH:mm', 'The time format must be HH:mm', '時刻はHH:mm形式で入力してください', 'L’heure doit être au format HH:mm',
  'La hora debe tener el formato HH:mm', 'Формат времени: HH:mm', 'O horário deve estar no formato HH:mm', 'Das Zeitformat muss HH:mm sein')
add('请至少添加一个时间段', 'Add at least one time slot', '予約枠を1つ以上追加してください', 'Ajoutez au moins un créneau',
  'Añada al menos una franja horaria', 'Добавьте хотя бы один временной интервал', 'Adicione pelo menos um horário',
  'Bitte mindestens ein Zeitfenster hinzufügen')
add('无权操作其他校区的时间段', 'You cannot modify time slots at other campuses', '他校舎の予約枠を操作する権限がありません',
  'Vous ne pouvez pas modifier les créneaux des autres sites', 'No puede modificar franjas de otras sedes', 'Нет прав на изменение интервалов других филиалов',
  'Você não pode modificar horários de outras unidades', 'Keine Berechtigung zum Bearbeiten von Zeitfenstern anderer Standorte')
add('无权操作其他校区的学员', 'You cannot modify students at other campuses', '他校舎の学生を操作する権限がありません',
  'Vous ne pouvez pas modifier les élèves des autres sites', 'No puede modificar estudiantes de otras sedes', 'Нет прав на изменение студентов других филиалов',
  'Você não pode modificar alunos de outras unidades', 'Keine Berechtigung zum Bearbeiten von Schülern anderer Standorte')
add('老师不存在或已停用', 'The teacher does not exist or is inactive', '講師が存在しないか無効になっています',
  'L’enseignant est introuvable ou inactif', 'El docente no existe o está inactivo', 'Преподаватель не существует или отключён',
  'O professor não existe ou está inativo', 'Lehrkraft nicht vorhanden oder deaktiviert')
add('只能指定本校区的老师', 'You can only assign teachers at your campus', '所属校舎の講師のみ指定できます',
  'Vous pouvez désigner uniquement des enseignants de votre site', 'Solo puede asignar docentes de su sede',
  'Можно назначать только преподавателей своего филиала',
  'Você só pode atribuir professores da sua unidade', 'Sie können nur Lehrkräfte des eigenen Standorts zuweisen')
add('只能在本校区发布时间段', 'You can only publish time slots at your campus', '所属校舎の予約枠のみ公開できます',
  'Vous pouvez publier des créneaux uniquement sur votre site', 'Solo puede publicar franjas en su sede', 'Можно публиковать интервалы только своего филиала',
  'Você só pode publicar horários na sua unidade', 'Sie können nur Zeitfenster am eigenen Standort veröffentlichen')
add('日期区间不能超过一年', 'The date range cannot exceed one year', '日付の範囲は1年以内にしてください',
  'La période ne peut pas dépasser un an', 'El intervalo de fechas no puede superar un año', 'Диапазон дат не может превышать один год',
  'O período não pode exceder um ano', 'Der Datumsbereich darf ein Jahr nicht überschreiten')
add('时间段 {0}-{1} 结束时间必须晚于开始时间', 'Time slot {0}-{1}: the end must be after the start',
  '予約枠{0}-{1}：終了時刻は開始時刻より後にしてください', 'Créneau {0}-{1} : la fin doit être postérieure au début',
  'Franja {0}-{1}: el fin debe ser posterior al inicio', 'Интервал {0}-{1}: окончание должно быть позже начала',
  'Horário {0}-{1}: o fim deve ser posterior ao início', 'Zeitfenster {0}-{1}: Das Ende muss nach dem Beginn liegen')
add('一次最多生成 1000 个时间段', 'At most 1,000 time slots can be generated at once', '一度に作成できる予約枠は1000件までです',
  'Limite de 1 000 créneaux par génération', 'Se pueden generar hasta 1000 franjas a la vez', 'Можно создать не более 1000 интервалов за раз',
  'É possível gerar até 1.000 horários por vez', 'Es können höchstens 1.000 Zeitfenster auf einmal erstellt werden')
add('所选日期范围内没有符合条件的日期', 'No dates in the selected range meet the criteria', '選択した期間に条件に合う日付がありません',
  'Aucune date de la période ne remplit les critères', 'No hay fechas que cumplan los criterios en el intervalo',
  'В выбранном периоде нет подходящих дат', 'Nenhuma data no período atende aos critérios', 'Im gewählten Zeitraum gibt es keine passenden Daten')
add('时间已过', 'The time has passed', '時刻が過ぎています', 'L’heure est passée', 'La hora ya ha pasado', 'Время уже прошло',
  'O horário já passou', 'Der Zeitpunkt liegt in der Vergangenheit')
add('与该老师已有时间段重叠', 'Overlaps with an existing time slot for this teacher', 'この講師の既存の予約枠と重複しています',
  'Chevauche un créneau existant de cet enseignant', 'Se solapa con una franja existente de este docente', 'Пересекается с интервалом этого преподавателя',
  'Sobrepõe um horário existente deste professor', 'Überschneidung mit einem bestehenden Zeitfenster dieser Lehrkraft')
add('没有可生成的时间段（全部重叠或已过期）', 'No time slots can be generated (all overlap or have expired)',
  '作成できる予約枠がありません（すべて重複または期限切れです）', 'Aucun créneau disponible (tous se chevauchent ou sont passés)',
  'No se pueden generar franjas (todas se solapan o han vencido)', 'Нет доступных интервалов (все пересекаются или истекли)',
  'Nenhum horário pode ser gerado (todos se sobrepõem ou expiraram)', 'Keine Zeitfenster erstellbar (alle überschneiden sich oder sind abgelaufen)')
add('该时间段已有面谈记录，不能删除', 'This time slot has a consultation record and cannot be deleted',
  'この予約枠には面談記録があるため削除できません', 'Ce créneau comporte un compte rendu d’entretien et ne peut pas être supprimé',
  'Esta franja tiene un registro de entrevista y no se puede eliminar', 'У интервала есть запись консультации, удаление невозможно',
  'Este horário tem um registro de orientação e não pode ser excluído', 'Dieses Zeitfenster hat einen Beratungsbericht und kann nicht gelöscht werden')
add('该时间段已被预约或不可用', 'This time slot is booked or unavailable', 'この予約枠は予約済みまたは利用できません',
  'Ce créneau est réservé ou indisponible', 'Esta franja está reservada o no disponible', 'Интервал занят или недоступен',
  'Este horário está reservado ou indisponível', 'Dieses Zeitfenster ist gebucht oder nicht verfügbar')
add('该时间段当前没有预约', 'This time slot currently has no booking', 'この予約枠には現在予約がありません',
  'Ce créneau n’a actuellement aucune réservation', 'Esta franja no tiene ninguna reserva actualmente', 'В этом интервале сейчас нет записи',
  'Este horário não tem reserva no momento', 'Dieses Zeitfenster hat derzeit keine Buchung')
add('已有面谈记录，不能取消预约', 'A consultation record exists; the booking cannot be cancelled', '面談記録があるため予約を取り消せません',
  'Un compte rendu d’entretien existe ; la réservation ne peut pas être annulée', 'Existe un registro de entrevista; no se puede cancelar la reserva',
  'Есть запись консультации, отмена бронирования невозможна', 'Há um registro de orientação; a reserva não pode ser cancelada',
  'Ein Beratungsbericht ist vorhanden; die Buchung kann nicht storniert werden')
add('该时间段已有记录，请直接编辑', 'This time slot already has a record. Edit it directly', 'この予約枠には既に記録があります。既存の記録を編集してください',
  'Ce créneau a déjà un compte rendu. Modifiez-le directement', 'Esta franja ya tiene un registro. Edítelo directamente',
  'У интервала уже есть запись. Отредактируйте её', 'Este horário já tem um registro. Edite-o diretamente',
  'Dieses Zeitfenster hat bereits einen Eintrag. Bitte direkt bearbeiten')
add('该时间段尚无学生预约', 'No student has booked this time slot yet', 'この予約枠にはまだ学生の予約がありません',
  'Aucun élève n’a encore réservé ce créneau', 'Ningún estudiante ha reservado esta franja todavía', 'Ни один студент ещё не записался на этот интервал',
  'Nenhum aluno reservou este horário ainda', 'Für dieses Zeitfenster hat noch kein Schüler gebucht')
add('请上传文件', 'Please upload a file', 'ファイルをアップロードしてください', 'Veuillez téléverser un fichier', 'Suba un archivo',
  'Загрузите файл', 'Envie um arquivo', 'Bitte eine Datei hochladen')
add('该申请已删除', 'This request has been deleted', 'この申請は削除されています', 'Cette demande a été supprimée', 'Esta solicitud se ha eliminado',
  'Заявка удалена', 'Esta solicitação foi excluída', 'Dieser Antrag wurde gelöscht')
add('已返还的申请不能修改', 'Returned requests cannot be edited', '返却済みの申請は編集できません', 'Les demandes rendues ne peuvent pas être modifiées',
  'No se pueden editar solicitudes devueltas', 'Возвращённые заявки нельзя изменять', 'Solicitações devolvidas não podem ser editadas',
  'Zurückgegebene Anträge können nicht bearbeitet werden')
add('已超过{0}小时，申请已锁定，无法再进行任何修改', 'More than {0} hours have passed. The request is locked and cannot be edited',
  '{0}時間を過ぎたため申請がロックされています。これ以降は一切変更できません',
  'Plus de {0} heures se sont écoulées. La demande est verrouillée et ne peut plus être modifiée',
  'Han pasado más de {0} horas. La solicitud está bloqueada y no admite cambios',
  'Прошло более {0} часов. Заявка заблокирована, изменения невозможны',
  'Já passaram mais de {0} horas. A solicitação está bloqueada e não pode ser editada',
  'Mehr als {0} Stunden sind vergangen. Der Antrag ist gesperrt und kann nicht mehr geändert werden')
add('提交后的{0}小时内仅可修改{1}次，您已修改过', 'Only {1} edits are allowed within {0} hours of submission. You have used them',
  '提出後{0}時間以内の変更は{1}回までです。変更回数の上限に達しています',
  'Seules {1} modifications sont autorisées dans les {0} heures suivant l’envoi. Vous les avez utilisées',
  'Solo se permiten {1} cambios en las {0} horas posteriores al envío. Ya los ha utilizado',
  'Допускается только {1} изменений за {0} часов после подачи. Лимит исчерпан',
  'São permitidas apenas {1} edições nas {0} horas após o envio. Você já as utilizou',
  'Innerhalb von {0} Stunden nach Einreichung sind nur {1} Änderungen erlaubt. Diese wurden bereits genutzt')
add('份数最多 100', 'At most 100 copies are allowed', '部数は100部までです', '100 exemplaires maximum', 'Se permiten hasta 100 copias',
  'Допускается не более 100 копий', 'São permitidas até 100 cópias', 'Höchstens 100 Exemplare erlaubt')
add('份数至少为 1', 'At least 1 copy is required', '部数は1部以上にしてください', 'Au moins 1 exemplaire est requis', 'Se requiere al menos 1 copia',
  'Необходима хотя бы 1 копия', 'É necessária pelo menos 1 cópia', 'Mindestens 1 Exemplar erforderlich')
add('仅限 PDF、JPG 格式文档', 'Only PDF and JPG files are allowed', 'PDF・JPG形式のファイルのみ対応しています',
  'Seuls les fichiers PDF et JPG sont acceptés', 'Solo se admiten archivos PDF y JPG', 'Разрешены только файлы PDF и JPG',
  'Somente arquivos PDF e JPG são aceitos', 'Nur PDF- und JPG-Dateien sind erlaubt')
add('无法自动识别 PDF 页数，请填写页数', 'The PDF page count could not be detected. Enter it manually',
  'PDFのページ数を自動取得できません。ページ数を入力してください', 'Le nombre de pages PDF n’a pas pu être détecté. Saisissez-le',
  'No se pudo detectar el número de páginas PDF. Introdúzcalo manualmente', 'Не удалось определить число страниц PDF. Укажите его вручную',
  'Não foi possível detectar o número de páginas do PDF. Informe-o manualmente', 'Die PDF-Seitenzahl konnte nicht ermittelt werden. Bitte manuell eingeben')
add('该时间段已被预约或不可预约，请选择其他时间段', 'This time slot is booked or unavailable. Choose another',
  'この予約枠は予約済みまたは予約できません。別の枠を選択してください', 'Ce créneau est réservé ou indisponible. Choisissez-en un autre',
  'Esta franja está reservada o no disponible. Seleccione otra', 'Интервал занят или недоступен. Выберите другой',
  'Este horário está reservado ou indisponível. Escolha outro', 'Dieses Zeitfenster ist gebucht oder nicht buchbar. Bitte ein anderes wählen')
add('没有找到您的这条预约', 'Your booking was not found', '該当する予約が見つかりません', 'Votre réservation est introuvable',
  'No se ha encontrado su reserva', 'Ваша запись не найдена', 'Sua reserva não foi encontrada', 'Ihre Buchung wurde nicht gefunden')
add('面谈前{0}小时将无法取消预约', 'Bookings cannot be cancelled within {0} hours of the consultation',
  '面談開始の{0}時間前から予約を取り消せません', 'L’annulation est impossible dans les {0} heures précédant l’entretien',
  'No se puede cancelar en las {0} horas previas a la entrevista', 'Отмена невозможна менее чем за {0} часов до консультации',
  'Não é possível cancelar nas {0} horas anteriores à orientação', 'Innerhalb von {0} Stunden vor der Beratung ist keine Stornierung möglich')
add('书类修改仅支持上传 txt 文件', 'Document revision only accepts txt files', '書類添削でアップロードできるのはtxtファイルのみです',
  'La correction de documents accepte uniquement les fichiers txt', 'La revisión de documentos solo admite archivos txt',
  'Для проверки документов принимаются только файлы txt', 'A revisão de documentos aceita apenas arquivos txt',
  'Die Dokumentenkorrektur akzeptiert nur txt-Dateien')
add('当前申请已不可修改', 'This request can no longer be edited', 'この申請は現在変更できません', 'Cette demande ne peut plus être modifiée',
  'Esta solicitud ya no se puede editar', 'Эту заявку больше нельзя изменить', 'Esta solicitação não pode mais ser editada',
  'Dieser Antrag kann nicht mehr bearbeitet werden')
add('只有待打印的申请可以取消', 'Only pending print requests can be cancelled', '印刷待ちの申請のみ取り消せます',
  'Seules les demandes en attente d’impression peuvent être annulées', 'Solo se pueden cancelar solicitudes pendientes de impresión',
  'Можно отменять только заявки, ожидающие печати', 'Somente solicitações aguardando impressão podem ser canceladas',
  'Nur ausstehende Druckanträge können storniert werden')
add('该申请已取消', 'This request has been cancelled', 'この申請は取り消されています', 'Cette demande a été annulée', 'Esta solicitud se ha cancelado',
  'Заявка отменена', 'Esta solicitação foi cancelada', 'Dieser Antrag wurde storniert')
add('月份格式应为 YYYY-MM', 'The month format must be YYYY-MM', '月はYYYY-MM形式で入力してください', 'Le mois doit être au format YYYY-MM',
  'El mes debe tener el formato YYYY-MM', 'Формат месяца: YYYY-MM', 'O mês deve estar no formato YYYY-MM', 'Das Monatsformat muss YYYY-MM sein')
add('文件地址无效，请重新上传', 'Invalid file URL. Upload the file again', 'ファイルのURLが無効です。再度アップロードしてください',
  'Adresse du fichier invalide. Téléversez-le à nouveau', 'Dirección de archivo no válida. Súbalo de nuevo', 'Недопустимый адрес файла. Загрузите его заново',
  'Endereço de arquivo inválido. Envie-o novamente', 'Ungültige Dateiadresse. Bitte erneut hochladen')
add('自定义范围请至少选择一个校区或员工', 'Select at least one campus or staff member for a custom scope',
  '範囲を指定する場合は校舎または職員を1つ以上選択してください', 'Pour un périmètre personnalisé, sélectionnez au moins un site ou employé',
  'Seleccione al menos una sede o empleado para el alcance personalizado', 'Для своего диапазона выберите хотя бы один филиал или сотрудника',
  'Selecione pelo menos uma unidade ou funcionário para o escopo personalizado',
  'Für einen eigenen Bereich bitte mindestens einen Standort oder Mitarbeiter auswählen')
add('工时不能超过 24 小时', 'Work hours cannot exceed 24 hours', '勤務時間は24時間以内にしてください',
  'La durée de travail ne peut pas dépasser 24 heures', 'Las horas de trabajo no pueden superar las 24 horas', 'Рабочее время не может превышать 24 часа',
  'O tempo de trabalho não pode exceder 24 horas', 'Die Arbeitszeit darf 24 Stunden nicht überschreiten')
add('工时必须大于 0', 'Work hours must be greater than 0', '勤務時間は0より大きくしてください', 'La durée de travail doit être supérieure à 0',
  'Las horas de trabajo deben ser mayores que 0', 'Рабочее время должно быть больше 0', 'As horas de trabalho devem ser maiores que 0',
  'Die Arbeitszeit muss größer als 0 sein')
add('关联课次不存在、已取消或不是本人的课次', 'The linked lesson does not exist, is cancelled, or is not yours',
  '関連する授業が存在しないか、取り消されているか、自分の担当ではありません', 'La séance liée est introuvable, annulée ou ne vous appartient pas',
  'La sesión vinculada no existe, está cancelada o no le pertenece', 'Связанное занятие не существует, отменено или не ваше',
  'A aula vinculada não existe, foi cancelada ou não é sua', 'Der verknüpfte Termin fehlt, wurde abgesagt oder gehört nicht Ihnen')
add('不能解除已关联的课次', 'A linked lesson cannot be removed', '申請に紐づいた授業は解除できません', 'La séance associée ne peut pas être dissociée',
  'No se puede desvincular la clase', 'Нельзя отвязать занятие', 'Não é possível desvincular a aula', 'Die verknüpfte Unterrichtsstunde kann nicht entfernt werden')
add('该课次已申报过', 'This lesson has already been claimed', 'この授業は既に申請されています', 'Cette séance a déjà été déclarée',
  'Esta sesión ya se ha declarado', 'Заявка по этому занятию уже подана', 'Esta aula já foi declarada', 'Dieser Termin wurde bereits abgerechnet')
add('未设置默认时薪，请填写时薪', 'No default hourly rate is set. Enter a rate', '既定の時給が設定されていません。時給を入力してください',
  'Aucun taux horaire par défaut. Saisissez un taux', 'No hay tarifa horaria predeterminada. Introduzca una',
  'Ставка по умолчанию не задана. Укажите почасовую ставку', 'Não há valor por hora padrão. Informe um valor',
  'Kein Standardstundensatz festgelegt. Bitte einen Stundensatz eingeben')
add('未设置默认时薪，请逐条申报并填写时薪', 'No default hourly rate is set. Submit each claim separately with a rate',
  '既定の時給が設定されていません。1件ずつ時給を入力して申請してください', 'Aucun taux horaire par défaut. Déclarez chaque séance séparément avec son taux',
  'No hay tarifa horaria predeterminada. Declare cada sesión por separado con su tarifa',
  'Ставка по умолчанию не задана. Подавайте заявки по отдельности с указанием ставки',
  'Não há valor por hora padrão. Declare cada aula separadamente com seu valor',
  'Kein Standardstundensatz festgelegt. Bitte jeden Antrag einzeln mit Stundensatz einreichen')
add('所选课次均已申报或不可申报', 'All selected lessons are already claimed or ineligible', '選択した授業はすべて申請済みまたは申請対象外です',
  'Toutes les séances choisies sont déjà déclarées ou non admissibles', 'Todas las sesiones seleccionadas ya están declaradas o no son elegibles',
  'Все выбранные занятия уже заявлены или недоступны для заявки', 'Todas as aulas selecionadas já foram declaradas ou não são elegíveis',
  'Alle gewählten Termine wurden bereits abgerechnet oder sind nicht abrechenbar')
add('只能修改本人的申报', 'You can only edit your own claims', '自分の申請のみ編集できます', 'Vous pouvez modifier uniquement vos déclarations',
  'Solo puede editar sus propias declaraciones', 'Можно изменять только свои заявки', 'Você só pode editar suas próprias declarações',
  'Sie können nur eigene Anträge bearbeiten')
add('已通过的申报不能修改', 'Approved claims cannot be edited', '承認済みの申請は編集できません', 'Les déclarations approuvées ne peuvent pas être modifiées',
  'No se pueden editar declaraciones aprobadas', 'Одобренные заявки нельзя изменять', 'Declarações aprovadas não podem ser editadas',
  'Genehmigte Anträge können nicht bearbeitet werden')
add('只能删除本人的申报', 'You can only delete your own claims', '自分の申請のみ削除できます', 'Vous pouvez supprimer uniquement vos déclarations',
  'Solo puede eliminar sus propias declaraciones', 'Можно удалять только свои заявки', 'Você só pode excluir suas próprias declarações',
  'Sie können nur eigene Anträge löschen')
add('已通过的申报不能删除', 'Approved claims cannot be deleted', '承認済みの申請は削除できません', 'Les déclarations approuvées ne peuvent pas être supprimées',
  'No se pueden eliminar declaraciones aprobadas', 'Одобренные заявки нельзя удалять', 'Declarações aprovadas não podem ser excluídas',
  'Genehmigte Anträge können nicht gelöscht werden')
add('不通过时请填写原因', 'Enter a reason when rejecting', '却下する場合は理由を入力してください', 'Indiquez un motif en cas de refus',
  'Indique un motivo al rechazar', 'Укажите причину отказа', 'Informe um motivo ao rejeitar', 'Bei Ablehnung bitte einen Grund eingeben')
add('不能审核自己的工资申报', 'You cannot review your own wage claims', '自分の給与申請は審査できません', 'Vous ne pouvez pas valider vos propres déclarations de salaire',
  'No puede revisar sus propias solicitudes salariales', 'Нельзя проверять собственные заявки на оплату',
  'Você não pode revisar suas próprias solicitações de salário',
  'Sie können eigene Gehaltsanträge nicht prüfen')
add('没有可审核的记录（不在您的审核范围内）', 'No records available for review (outside your review scope)',
  '審査できる記録がありません（審査範囲外です）', 'Aucune déclaration à examiner (hors de votre périmètre)',
  'No hay registros para revisar (fuera de su alcance de revisión)', 'Нет доступных записей для проверки (вне вашей области проверки)',
  'Não há registros para revisar (fora do seu escopo de revisão)', 'Keine prüfbaren Einträge vorhanden (außerhalb Ihres Prüfbereichs)')

add('Logo 地址不合法，请重新上传', 'Invalid logo URL. Upload it again', 'ロゴのURLが無効です。再度アップロードしてください',
  'Adresse du logo invalide. Téléversez-le à nouveau', 'Dirección del logotipo no válida. Súbalo de nuevo', 'Недопустимый адрес логотипа. Загрузите его заново',
  'Endereço do logotipo inválido. Envie-o novamente', 'Ungültige Logo-Adresse. Bitte erneut hochladen')
add('请输入六位十六进制颜色', 'Enter a six-digit hexadecimal color', '6桁の16進カラーコードを入力してください',
  'Saisissez une couleur hexadécimale à six chiffres', 'Introduzca un color hexadecimal de seis dígitos', 'Введите шестизначный шестнадцатеричный цвет',
  'Informe uma cor hexadecimal de seis dígitos', 'Bitte einen sechsstelligen Hexadezimal-Farbcode eingeben')
add('无权查看该学员', 'You cannot view this student', 'この学生を閲覧する権限がありません', 'Vous ne pouvez pas consulter cet élève',
  'No puede ver este estudiante', 'Нет прав на просмотр студента', 'Você não pode visualizar este aluno',
  'Keine Berechtigung zum Anzeigen dieses Schülers')
add('该客户已转为学员', 'This customer has already become a student', 'この顧客は既に学生に移行しています', 'Ce client est déjà devenu élève',
  'Este cliente ya se ha convertido en estudiante', 'Клиент уже стал студентом', 'Este cliente já se tornou aluno',
  'Dieser Kunde ist bereits als Schüler erfasst')
add('学号生成失败，请重试', 'Failed to generate a student ID. Try again', '学生番号を生成できませんでした。再度お試しください',
  'Impossible de générer le numéro d’élève. Réessayez', 'No se pudo generar el número de estudiante. Vuelva a intentarlo',
  'Не удалось создать номер студента. Повторите попытку', 'Não foi possível gerar a matrícula. Tente novamente',
  'Schülernummer konnte nicht erstellt werden. Bitte erneut versuchen')
add('无权编辑该学员档案', 'You cannot edit this student’s profile', 'この学生の記録を編集する権限がありません',
  'Vous ne pouvez pas modifier le dossier de cet élève', 'No puede editar el expediente de este estudiante', 'Нет прав на изменение личного дела студента',
  'Você não pode editar o cadastro deste aluno', 'Keine Berechtigung zum Bearbeiten dieser Schülerakte')
add('无权删除该学员', 'You cannot delete this student', 'この学生を削除する権限がありません', 'Vous ne pouvez pas supprimer cet élève',
  'No puede eliminar este estudiante', 'Нет прав на удаление студента', 'Você não pode excluir este aluno',
  'Keine Berechtigung zum Löschen dieses Schülers')
add('该学员未被删除', 'This student has not been deleted', 'この学生は削除されていません', 'Cet élève n’a pas été supprimé',
  'Este estudiante no está eliminado', 'Студент не удалён', 'Este aluno não foi excluído', 'Dieser Schüler wurde nicht gelöscht')
add('无权恢复该学员', 'You cannot restore this student', 'この学生を復元する権限がありません', 'Vous ne pouvez pas restaurer cet élève',
  'No puede restaurar este estudiante', 'Нет прав на восстановление студента', 'Você não pode restaurar este aluno',
  'Keine Berechtigung zum Wiederherstellen dieses Schülers')
add('合格院校必填', 'The admitting institution is required', '合格した学校名を入力してください', 'L’établissement d’admission est obligatoire',
  'La institución de admisión es obligatoria', 'Укажите учебное заведение, куда зачислен студент', 'A instituição de admissão é obrigatória',
  'Die aufnehmende Bildungseinrichtung ist erforderlich')
add('语言学校为必填项', 'The language school is required', '日本語学校を入力してください', 'L’école de langue est obligatoire',
  'La escuela de idiomas es obligatoria', 'Укажите языковую школу', 'A escola de idiomas é obrigatória', 'Die Sprachschule ist erforderlich')
add('最终学历不在可选范围内', 'The qualification is not among the available options', '最終学歴が選択肢に含まれていません',
  'Le diplôme ne figure pas parmi les options', 'El nivel educativo no está entre las opciones disponibles', 'Уровень образования отсутствует в списке',
  'A formação não está entre as opções disponíveis', 'Der Bildungsabschluss gehört nicht zu den verfügbaren Optionen')
add('学科分类不在可选范围内', 'The subject category is not among the available options', '学科分類が選択肢に含まれていません',
  'La catégorie disciplinaire ne figure pas parmi les options', 'La categoría de asignatura no está entre las opciones disponibles',
  'Категория дисциплины отсутствует в списке', 'A categoria de disciplina não está entre as opções disponíveis',
  'Die Fachkategorie gehört nicht zu den verfügbaren Optionen')
add('志望学位不在可选范围内', 'The intended degree is not among the available options', '志望学位が選択肢に含まれていません',
  'Le diplôme visé ne figure pas parmi les options', 'El título deseado no está entre las opciones disponibles', 'Желаемая степень отсутствует в списке',
  'O grau pretendido não está entre as opções disponíveis', 'Der angestrebte Abschluss gehört nicht zu den verfügbaren Optionen')
add('{0}：只能选择教师身份的工号', '{0}: only staff IDs with teacher status may be selected', '{0}：講師の職員番号のみ選択できます',
  '{0} : seuls les matricules d’enseignants sont acceptés', '{0}: solo se admiten números de empleado con función de docente',
  '{0}: можно выбрать только табельный номер преподавателя', '{0}: selecione apenas matrículas de professores',
  '{0}: Nur Personalnummern von Lehrkräften können ausgewählt werden')
add('EJU 成绩最多录入 {0} 回', 'At most {0} EJU exam results may be entered', 'EJUの成績は{0}回分まで登録できます',
  'Au maximum {0} sessions EJU peuvent être saisies', 'Se pueden registrar hasta {0} resultados EJU', 'Можно внести результаты не более {0} экзаменов EJU',
  'É possível registrar até {0} resultados EJU', 'Es können höchstens {0} EJU-Ergebnisse erfasst werden')
add('EJU 回数只能是 1~{0}', 'The EJU attempt number must be between 1 and {0}', 'EJUの受験回は1〜{0}で指定してください',
  'Le numéro de session EJU doit être compris entre 1 et {0}', 'El número de intento EJU debe estar entre 1 y {0}',
  'Номер попытки EJU должен быть от 1 до {0}', 'O número da tentativa EJU deve estar entre 1 e {0}', 'Die EJU-Versuchsnummer muss zwischen 1 und {0} liegen')
add('EJU 第 {0} 回重复', 'Duplicate EJU attempt {0}', 'EJUの第{0}回が重複しています', 'Session EJU {0} en double',
  'Intento EJU {0} duplicado', 'Попытка EJU {0} повторяется', 'Tentativa EJU {0} duplicada', 'EJU-Versuch {0} ist doppelt vorhanden')
add('合格信息最多 {0} 条', 'At most {0} admission results may be entered', '合格情報は{0}件まで登録できます',
  'Au maximum {0} résultats d’admission sont autorisés', 'Se permiten hasta {0} resultados de admisión', 'Допускается не более {0} записей о зачислении',
  'São permitidos até {0} resultados de admissão', 'Es sind höchstens {0} Zulassungsergebnisse erlaubt')
add('请输入有效的 IANA 时区名称', 'Enter a valid IANA time zone name', '正しい IANA タイムゾーン名を入力してください',
  'Saisissez un nom de fuseau horaire IANA valide', 'Introduce un nombre de zona horaria IANA válido',
  'Введите допустимое название часового пояса IANA', 'Informe um nome de fuso horário IANA válido', 'Geben Sie einen gültigen IANA-Zeitzonennamen ein')
add('无效的时区：{0}', 'Invalid time zone: {0}', '無効なタイムゾーン：{0}', 'Fuseau horaire invalide : {0}',
  'Zona horaria no válida: {0}', 'Недопустимый часовой пояс: {0}', 'Fuso horário inválido: {0}', 'Ungültige Zeitzone: {0}')
add('校区代码已存在（可能在已删除列表中）', 'The campus code already exists (possibly in deleted items)',
  '校舎コードは既に存在します（削除済み一覧も確認してください）', 'Ce code de site existe déjà (peut-être dans les éléments supprimés)',
  'El código de sede ya existe (posiblemente en la lista de eliminados)', 'Код филиала уже существует (возможно, в списке удалённых)',
  'O código da unidade já existe (possivelmente nos excluídos)', 'Der Standortcode ist bereits vorhanden (möglicherweise unter gelöschten Einträgen)')
add('校区代码已存在', 'The campus code already exists', '校舎コードは既に存在します', 'Ce code de site existe déjà',
  'El código de sede ya existe', 'Код филиала уже существует', 'O código da unidade já existe', 'Der Standortcode ist bereits vorhanden')
add('校区不存在或已删除', 'The campus does not exist or is deleted', '校舎が存在しないか削除されています',
  'Le site est introuvable ou supprimé', 'La sede no existe o está eliminada', 'Филиал не существует или удалён',
  'A unidade não existe ou foi excluída', 'Standort nicht vorhanden oder gelöscht')
add('至少保留一个校区', 'At least one campus must remain', '校舎を1つ以上残してください', 'Au moins un site doit être conservé',
  'Debe conservar al menos una sede', 'Должен остаться хотя бы один филиал', 'É necessário manter pelo menos uma unidade',
  'Mindestens ein Standort muss erhalten bleiben')
add('校区不存在或未删除', 'The campus does not exist or is not deleted', '校舎が存在しないか削除されていません',
  'Le site est introuvable ou n’est pas supprimé', 'La sede no existe o no está eliminada', 'Филиал не существует или не удалён',
  'A unidade não existe ou não foi excluída', 'Standort nicht vorhanden oder nicht gelöscht')
add('未知的权限点：{0}', 'Unknown permission: {0}', '不明な権限：{0}', 'Autorisation inconnue : {0}', 'Permiso desconocido: {0}',
  'Неизвестное право: {0}', 'Permissão desconhecida: {0}', 'Unbekannte Berechtigung: {0}')
add('只有超级管理员可以创建拥有全部权限的角色', 'Only super administrators can create roles with full permissions',
  '全権限を持つロールを作成できるのはスーパー管理者のみです', 'Seuls les super-administrateurs peuvent créer des rôles avec tous les droits',
  'Solo los superadministradores pueden crear roles con todos los permisos', 'Только суперадминистраторы могут создавать роли с полными правами',
  'Somente superadministradores podem criar perfis com todas as permissões', 'Nur Superadministratoren können Rollen mit allen Rechten anlegen')
add('角色名称已存在', 'The role name already exists', 'ロール名は既に存在します', 'Ce nom de rôle existe déjà', 'El nombre del rol ya existe',
  'Название роли уже существует', 'O nome do perfil já existe', 'Der Rollenname ist bereits vorhanden')
add('系统内置角色不可改名', 'Built-in roles cannot be renamed', 'システム標準のロール名は変更できません', 'Les rôles système ne peuvent pas être renommés',
  'No se pueden renombrar los roles del sistema', 'Встроенные роли нельзя переименовывать', 'Perfis do sistema não podem ser renomeados',
  'Integrierte Systemrollen können nicht umbenannt werden')
add('系统内置角色不可去掉「全部权限」', 'Full permissions cannot be removed from built-in roles',
  'システム標準のロールから「全権限」を外すことはできません', 'Tous les droits ne peuvent pas être retirés des rôles système',
  'No se pueden quitar todos los permisos de los roles del sistema', 'У встроенных ролей нельзя отобрать полные права',
  'Não é possível remover todas as permissões de perfis do sistema', 'Integrierten Systemrollen können nicht alle Rechte entzogen werden')
add('只有超级管理员可以修改拥有全部权限的角色', 'Only super administrators can edit roles with full permissions',
  '全権限を持つロールを編集できるのはスーパー管理者のみです', 'Seuls les super-administrateurs peuvent modifier les rôles avec tous les droits',
  'Solo los superadministradores pueden editar roles con todos los permisos', 'Только суперадминистраторы могут изменять роли с полными правами',
  'Somente superadministradores podem editar perfis com todas as permissões', 'Nur Superadministratoren können Rollen mit allen Rechten bearbeiten')
add('去掉「全部权限」后将没有有效的超级管理员', 'Removing full permissions would leave no active super administrator',
  '「全権限」を外すと有効なスーパー管理者がいなくなります', 'Retirer tous les droits laisserait le système sans super-administrateur actif',
  'Quitar todos los permisos dejaría el sistema sin superadministrador activo', 'Удаление полных прав оставит систему без действующего суперадминистратора',
  'Remover todas as permissões deixaria o sistema sem superadministrador ativo', 'Der Entzug aller Rechte würde keinen aktiven Superadministrator übrig lassen')
add('系统内置角色不可删除', 'Built-in roles cannot be deleted', 'システム標準のロールは削除できません', 'Les rôles système ne peuvent pas être supprimés',
  'No se pueden eliminar los roles del sistema', 'Встроенные роли нельзя удалять', 'Perfis do sistema não podem ser excluídos',
  'Integrierte Systemrollen können nicht gelöscht werden')
add('该角色下还有 {0} 个账号（含回收站），请先移除后再删除', 'This role has {0} accounts (including the recycle bin). Remove them before deleting',
  'このロールにはアカウントが{0}件あります（ゴミ箱を含む）。先に割当を外してから削除してください',
  'Ce rôle est attribué à {0} comptes (corbeille comprise). Retirez-les avant de supprimer',
  'Este rol tiene {0} cuentas (incluida la papelera). Retírelas antes de eliminarlo',
  'У роли {0} учётных записей (включая корзину). Сначала снимите назначения',
  'Este perfil tem {0} contas (incluindo a lixeira). Remova as atribuições antes de excluir',
  'Diese Rolle hat {0} Konten (einschließlich Papierkorb). Bitte vor dem Löschen die Zuweisungen entfernen')
add('课程名称已存在（可能已停用）', 'The course name already exists (possibly inactive)', '講座名は既に存在します（無効な講座も確認してください）',
  'Ce nom de cours existe déjà (peut-être désactivé)', 'El nombre del curso ya existe (posiblemente inactivo)',
  'Название курса уже существует (возможно, курс отключён)',
  'O nome do curso já existe (possivelmente inativo)', 'Der Kursname ist bereits vorhanden (möglicherweise deaktiviert)')
add('课程名称已存在', 'The course name already exists', '講座名は既に存在します', 'Ce nom de cours existe déjà', 'El nombre del curso ya existe',
  'Название курса уже существует', 'O nome do curso já existe', 'Der Kursname ist bereits vorhanden')
add('请输入非负数字', 'Enter a nonnegative number', '0以上の数値を入力してください', 'Saisissez un nombre positif ou nul',
  'Introduzca un número no negativo', 'Введите неотрицательное число', 'Informe um número não negativo', 'Bitte eine nichtnegative Zahl eingeben')
add('该账号是最后一个有效的超级管理员（拥有全部权限），不能{0}',
  'This account is the last active super administrator (with full permissions); cannot {0}',
  'このアカウントは最後の有効なスーパー管理者（全権限あり）のため、{0}できません',
  'Ce compte est le dernier super-administrateur actif (tous les droits) ; impossible de {0}',
  'Esta cuenta es el último superadministrador activo (todos los permisos); no se puede {0}',
  'Это последний действующий суперадминистратор (с полными правами); нельзя {0}',
  'Esta conta é o último superadministrador ativo (todas as permissões); não é possível {0}',
  'Dieses Konto ist der letzte aktive Superadministrator (mit allen Rechten); folgender Vorgang ist nicht möglich: {0}')
add('包含不存在的职务角色', 'One or more job roles do not exist', '存在しない職務ロールが含まれています', 'Un ou plusieurs rôles n’existent pas',
  'Uno o más roles no existen', 'Содержит несуществующие должностные роли', 'Um ou mais perfis de cargo não existem',
  'Enthält nicht vorhandene Funktionsrollen')
add('包含不存在的教授课程', 'One or more taught courses do not exist', '存在しない担当講座が含まれています', 'Un ou plusieurs cours enseignés n’existent pas',
  'Uno o más cursos impartidos no existen', 'Содержит несуществующие преподаваемые курсы', 'Um ou mais cursos lecionados não existem',
  'Enthält nicht vorhandene unterrichtete Kurse')
add('只有超级管理员可以分配超级管理员角色', 'Only super administrators can assign the super administrator role',
  'スーパー管理者ロールを割り当てられるのはスーパー管理者のみです', 'Seuls les super-administrateurs peuvent attribuer le rôle de super-administrateur',
  'Solo los superadministradores pueden asignar el rol de superadministrador', 'Только суперадминистраторы могут назначать роль суперадминистратора',
  'Somente superadministradores podem atribuir o perfil de superadministrador', 'Nur Superadministratoren können die Superadministratorrolle zuweisen')
add('工号已存在（可能在回收站中，可恢复后使用）', 'The staff ID already exists (it may be in the recycle bin and can be restored)',
  '職員番号は既に存在します（ゴミ箱にある場合は復元して利用できます）', 'Ce matricule existe déjà (il peut être restauré depuis la corbeille)',
  'El número de empleado ya existe (puede estar en la papelera y restaurarse)', 'Табельный номер уже существует (возможно восстановление из корзины)',
  'A matrícula já existe (pode estar na lixeira e ser restaurada)', 'Die Personalnummer ist bereits vorhanden (ggf. aus dem Papierkorb wiederherstellen)')
add('工号已被其他账号使用', 'The staff ID is used by another account', 'この職員番号は別のアカウントで使用されています',
  'Ce matricule est utilisé par un autre compte', 'Otra cuenta utiliza este número de empleado', 'Табельный номер используется другой учётной записью',
  'A matrícula está sendo usada por outra conta', 'Die Personalnummer wird von einem anderen Konto verwendet')
add('只有超级管理员可以调整超级管理员角色', 'Only super administrators can change the super administrator role',
  'スーパー管理者ロールを変更できるのはスーパー管理者のみです', 'Seuls les super-administrateurs peuvent modifier le rôle de super-administrateur',
  'Solo los superadministradores pueden cambiar el rol de superadministrador', 'Только суперадминистраторы могут менять роль суперадминистратора',
  'Somente superadministradores podem alterar o perfil de superadministrador', 'Nur Superadministratoren können die Superadministratorrolle ändern')
add('不能移除最后一个有效超级管理员的超级管理员角色', 'The last active super administrator’s role cannot be removed',
  '最後の有効なスーパー管理者からスーパー管理者ロールを外すことはできません', 'Le rôle du dernier super-administrateur actif ne peut pas être retiré',
  'No se puede quitar el rol al último superadministrador activo', 'Нельзя снять роль последнего действующего суперадминистратора',
  'Não é possível remover o perfil do último superadministrador ativo', 'Die Rolle des letzten aktiven Superadministrators kann nicht entfernt werden')
add('只有超级管理员可以重置超级管理员的密码', 'Only super administrators can reset a super administrator’s password',
  'スーパー管理者のパスワードをリセットできるのはスーパー管理者のみです', 'Seuls les super-administrateurs peuvent réinitialiser le mot de passe d’un super-administrateur',
  'Solo los superadministradores pueden restablecer la contraseña de un superadministrador',
  'Только суперадминистраторы могут сбрасывать пароль суперадминистратора',
  'Somente superadministradores podem redefinir a senha de um superadministrador',
  'Nur Superadministratoren können das Passwort eines Superadministrators zurücksetzen')
add('不能锁定自己的账号', 'You cannot lock your own account', '自分のアカウントはロックできません', 'Vous ne pouvez pas bloquer votre propre compte',
  'No puede bloquear su propia cuenta', 'Нельзя заблокировать свою учётную запись', 'Você não pode bloquear sua própria conta',
  'Sie können Ihr eigenes Konto nicht sperren')
add('工号不存在或已删除', 'The staff ID does not exist or is deleted', '職員番号が存在しないか削除されています',
  'Le matricule est introuvable ou supprimé', 'El número de empleado no existe o está eliminado', 'Табельный номер не существует или удалён',
  'A matrícula não existe ou foi excluída', 'Personalnummer nicht vorhanden oder gelöscht')
add('只有超级管理员可以锁定超级管理员', 'Only super administrators can lock a super administrator',
  'スーパー管理者をロックできるのはスーパー管理者のみです', 'Seuls les super-administrateurs peuvent bloquer un super-administrateur',
  'Solo los superadministradores pueden bloquear a un superadministrador', 'Только суперадминистраторы могут блокировать суперадминистратора',
  'Somente superadministradores podem bloquear um superadministrador', 'Nur Superadministratoren können einen Superadministrator sperren')
add('不能删除自己的账号', 'You cannot delete your own account', '自分のアカウントは削除できません', 'Vous ne pouvez pas supprimer votre propre compte',
  'No puede eliminar su propia cuenta', 'Нельзя удалить свою учётную запись', 'Você não pode excluir sua própria conta',
  'Sie können Ihr eigenes Konto nicht löschen')
add('只有超级管理员可以删除超级管理员', 'Only super administrators can delete a super administrator',
  'スーパー管理者を削除できるのはスーパー管理者のみです', 'Seuls les super-administrateurs peuvent supprimer un super-administrateur',
  'Solo los superadministradores pueden eliminar a un superadministrador', 'Только суперадминистраторы могут удалять суперадминистратора',
  'Somente superadministradores podem excluir um superadministrador', 'Nur Superadministratoren können einen Superadministrator löschen')
add('工号不存在或未删除', 'The staff ID does not exist or is not deleted', '職員番号が存在しないか削除されていません',
  'Le matricule est introuvable ou n’est pas supprimé', 'El número de empleado no existe o no está eliminado', 'Табельный номер не существует или не удалён',
  'A matrícula não existe ou não foi excluída', 'Personalnummer nicht vorhanden oder nicht gelöscht')
add('账号不存在或已停用', 'The account does not exist or is inactive', 'アカウントが存在しないか無効になっています',
  'Le compte est introuvable ou désactivé', 'La cuenta no existe o está inactiva', 'Учётная запись не существует или отключена',
  'A conta não existe ou está inativa', 'Konto nicht vorhanden oder deaktiviert')
add('仅限教职工', 'Staff only', '教職員のみ利用できます', 'Réservé au personnel', 'Solo para personal', 'Только для сотрудников',
  'Somente funcionários', 'Nur für Mitarbeitende')
add('仅限学生', 'Students only', '学生のみ利用できます', 'Réservé aux élèves', 'Solo para estudiantes', 'Только для студентов',
  'Somente alunos', 'Nur für Schüler')
add('锁定', 'lock', 'ロック', 'bloquer', 'bloquear', 'заблокировать', 'bloquear', 'Sperren')
add('删除', 'delete', '削除', 'supprimer', 'eliminar', 'удалить', 'excluir', 'Löschen')
add('担当老师', 'Assigned teacher', '担当講師', 'Enseignant responsable', 'Docente asignado', 'Назначенный преподаватель',
  'Professor responsável', 'Zuständige Lehrkraft')
add('签约老师', 'Contract teacher', '契約担当講師', 'Enseignant du contrat', 'Docente del contrato', 'Преподаватель по договору',
  'Professor do contrato', 'Vertragslehrkraft')
add('请输入数字', 'Enter a number', '数値を入力してください', 'Saisissez un nombre', 'Introduzca un número', 'Введите число', 'Informe um número', 'Bitte eine Zahl eingeben')
add('必须是整数', 'Must be an integer', '整数で入力してください', 'Doit être un entier', 'Debe ser un número entero', 'Требуется целое число', 'Deve ser um número inteiro', 'Muss eine ganze Zahl sein')
add('不能小于 {0}', 'Must not be less than {0}', '{0}未満にはできません', 'Ne peut pas être inférieur à {0}', 'No puede ser menor que {0}', 'Не может быть меньше {0}', 'Não pode ser menor que {0}', 'Darf nicht kleiner als {0} sein')
add('不能大于 {0}', 'Must not be greater than {0}', '{0}を超えることはできません', 'Ne peut pas être supérieur à {0}', 'No puede ser mayor que {0}', 'Не может быть больше {0}', 'Não pode ser maior que {0}', 'Darf nicht größer als {0} sein')
add('至少选择一个月份', 'Select at least one month', '月を1つ以上選択してください', 'Sélectionnez au moins un mois', 'Seleccione al menos un mes', 'Выберите хотя бы один месяц', 'Selecione pelo menos um mês', 'Wählen Sie mindestens einen Monat')
add('看板结束时刻必须晚于开始时刻', 'The board end time must be later than the start time', '時間割ボードの終了時刻は開始時刻より後に設定してください', 'L’heure de fin doit être postérieure à l’heure de début', 'La hora de fin debe ser posterior a la de inicio', 'Время окончания должно быть позже времени начала', 'O horário final deve ser posterior ao inicial', 'Die Endzeit muss nach der Startzeit liegen')
add('至少保留一个选项', 'Keep at least one option', '選択肢を1件以上残してください', 'Conservez au moins une option', 'Conserve al menos una opción', 'Оставьте хотя бы один вариант', 'Mantenha pelo menos uma opção', 'Mindestens eine Option muss erhalten bleiben')
add('该选项不可修改', 'This option cannot be edited', 'この選択肢は変更できません', 'Cette option ne peut pas être modifiée', 'Esta opción no se puede modificar', 'Этот вариант нельзя изменить', 'Esta opção não pode ser alterada', 'Diese Option kann nicht geändert werden')
add('至少保留一个可见选项', 'Keep at least one option visible', '表示する選択肢を1件以上残してください', 'Conservez au moins une option visible', 'Conserve al menos una opción visible', 'Оставьте хотя бы один видимый вариант', 'Mantenha pelo menos uma opção visível', 'Mindestens eine sichtbare Option muss erhalten bleiben')
add('已有选项不能删除，只能隐藏：{0}', 'Existing options cannot be deleted, only hidden: {0}', '既存の選択肢は削除できません。非表示にしてください：{0}', 'Les options existantes ne peuvent être que masquées : {0}', 'Las opciones existentes solo se pueden ocultar: {0}', 'Существующие варианты можно только скрыть: {0}', 'Opções existentes só podem ser ocultadas: {0}', 'Bestehende Optionen können nur ausgeblendet werden: {0}')
add('学生端确认课时已关闭，请联系老师确认', 'Student confirmation is disabled; ask the teacher to confirm', '学生による授業確認は無効です。講師に確認を依頼してください', 'La confirmation par l’élève est désactivée ; contactez l’enseignant', 'La confirmación del estudiante está desactivada; contacte al profesor', 'Подтверждение студентом отключено; обратитесь к преподавателю', 'A confirmação pelo aluno está desativada; fale com o professor', 'Die Bestätigung durch Schüler ist deaktiviert; wenden Sie sich an die Lehrkraft')
add('数据库名只能包含字母、数字、下划线和短横线', 'The database name may contain only letters, numbers, underscores, and hyphens',
  'データベース名に使用できるのは半角英数字、アンダースコア、ハイフンのみです', 'Le nom de la base ne peut contenir que des lettres, chiffres, traits de soulignement et tirets',
  'El nombre de la base de datos solo puede contener letras, números, guiones bajos y guiones', 'Имя базы данных может содержать только буквы, цифры, подчёркивания и дефисы',
  'O nome do banco pode conter apenas letras, números, sublinhados e hífens', 'Der Datenbankname darf nur Buchstaben, Zahlen, Unterstriche und Bindestriche enthalten')
add('工号只能包含字母、数字、下划线、点和短横线（2–30 位）', 'The staff ID may contain only letters, numbers, underscores, dots, and hyphens (2–30 characters)',
  '職員番号は2～30文字の半角英数字、アンダースコア、ピリオド、ハイフンで入力してください', 'Le matricule ne peut contenir que des lettres, chiffres, traits de soulignement, points et tirets (2 à 30 caractères)',
  'El número de empleado solo puede contener letras, números, guiones bajos, puntos y guiones (2–30 caracteres)', 'Табельный номер может содержать буквы, цифры, подчёркивания, точки и дефисы (2–30 символов)',
  'A matrícula pode conter apenas letras, números, sublinhados, pontos e hífens (2–30 caracteres)', 'Die Personalnummer darf nur Buchstaben, Zahlen, Unterstriche, Punkte und Bindestriche enthalten (2–30 Zeichen)')
add('安装码不正确，请查看服务器控制台或 server/.install-token', 'Invalid installation code. Check the server console or server/.install-token',
  'インストールコードが正しくありません。サーバーコンソールまたは server/.install-token を確認してください', 'Code d’installation incorrect. Consultez la console du serveur ou server/.install-token',
  'Código de instalación incorrecto. Consulte la consola del servidor o server/.install-token', 'Неверный код установки. Проверьте консоль сервера или server/.install-token',
  'Código de instalação incorreto. Consulte o console do servidor ou server/.install-token', 'Ungültiger Installationscode. Prüfen Sie die Serverkonsole oder server/.install-token')
add('安装码不正确', 'Invalid installation code', 'インストールコードが正しくありません', 'Code d’installation incorrect', 'Código de instalación incorrecto',
  'Неверный код установки', 'Código de instalação incorreto', 'Ungültiger Installationscode')
add('连接失败：{0}', 'Connection failed: {0}', '接続に失敗しました：{0}', 'Échec de la connexion : {0}', 'Error de conexión: {0}',
  'Ошибка подключения: {0}', 'Falha na conexão: {0}', 'Verbindung fehlgeschlagen: {0}')
add('安装正在进行中', 'Installation is in progress', 'インストール中です', 'Installation en cours', 'La instalación está en curso',
  'Выполняется установка', 'A instalação está em andamento', 'Installation läuft')
add('系统尚未安装', 'The system is not installed yet', 'システムはまだインストールされていません', 'Le système n’est pas encore installé', 'El sistema aún no está instalado',
  'Система ещё не установлена', 'O sistema ainda não está instalado', 'Das System ist noch nicht installiert')
add('访问地址应以 http:// 或 https:// 开头', 'The URL must start with http:// or https://', 'URL は http:// または https:// で始めてください',
  'L’adresse doit commencer par http:// ou https://', 'La dirección debe comenzar por http:// o https://', 'Адрес должен начинаться с http:// или https://',
  'O endereço deve começar com http:// ou https://', 'Die Adresse muss mit http:// oder https:// beginnen')
add('启用邮件前请填写 SMTP 服务器和发件地址', 'Enter the SMTP server and sender address before enabling email',
  'メール送信を有効にする前に、SMTP サーバーと送信元アドレスを入力してください', 'Renseignez le serveur SMTP et l’adresse d’expédition avant d’activer les e-mails',
  'Indique el servidor SMTP y la dirección del remitente antes de activar el correo', 'Перед включением почты укажите SMTP-сервер и адрес отправителя',
  'Informe o servidor SMTP e o endereço do remetente antes de ativar o e-mail', 'Geben Sie vor dem Aktivieren den SMTP-Server und die Absenderadresse ein')
add('请先启用并保存 SMTP 配置', 'Enable and save the SMTP settings first', 'SMTP 設定を有効にして保存してください',
  'Activez et enregistrez d’abord les paramètres SMTP', 'Active y guarde primero la configuración SMTP', 'Сначала включите и сохраните настройки SMTP',
  'Ative e salve primeiro as configurações SMTP', 'Aktivieren und speichern Sie zuerst die SMTP-Einstellungen')
add('SMTP 连接或认证失败：{0}', 'SMTP connection or authentication failed: {0}', 'SMTP の接続または認証に失敗しました：{0}',
  'Échec de la connexion ou de l’authentification SMTP : {0}', 'Error de conexión o autenticación SMTP: {0}', 'Ошибка подключения или аутентификации SMTP: {0}',
  'Falha na conexão ou autenticação SMTP: {0}', 'SMTP-Verbindung oder Authentifizierung fehlgeschlagen: {0}')
add('前缀只能包含字母、数字和短横线，最多 10 位', 'The prefix may contain only letters, numbers, and hyphens, up to 10 characters',
  '接頭辞は10文字以内の半角英数字またはハイフンで入力してください', 'Le préfixe ne peut contenir que des lettres, chiffres et tirets, sur 10 caractères maximum',
  'El prefijo solo puede contener letras, números y guiones, hasta 10 caracteres', 'Префикс может содержать только буквы, цифры и дефисы, до 10 символов',
  'O prefixo pode conter apenas letras, números e hífens, com no máximo 10 caracteres', 'Das Präfix darf nur Buchstaben, Zahlen und Bindestriche enthalten und höchstens 10 Zeichen lang sein')
add('文件过大（上限 {0}MB）', 'File too large (limit: {0} MB)', 'ファイルサイズが上限（{0}MB）を超えています', 'Fichier trop volumineux (limite : {0} Mo)',
  'El archivo es demasiado grande (límite: {0} MB)', 'Файл слишком большой (лимит: {0} МБ)', 'Arquivo muito grande (limite: {0} MB)', 'Datei zu groß (Limit: {0} MB)')
add('系统未开启邮件找回密码，请联系管理员重置', 'Email password recovery is disabled. Contact an administrator to reset your password',
  'メールによるパスワード再設定は有効になっていません。管理者に再設定を依頼してください', 'La récupération par e-mail est désactivée. Contactez un administrateur',
  'La recuperación por correo está desactivada. Contacte a un administrador', 'Восстановление пароля по почте отключено. Обратитесь к администратору',
  'A recuperação por e-mail está desativada. Contate um administrador', 'Die Passwortwiederherstellung per E-Mail ist deaktiviert. Wenden Sie sich an die Administration')
add('链接无效或已过期，请重新申请', 'The link is invalid or expired. Request a new one', 'リンクが無効または有効期限切れです。もう一度申請してください',
  'Le lien est invalide ou expiré. Faites une nouvelle demande', 'El enlace no es válido o ha caducado. Solicite uno nuevo', 'Ссылка недействительна или истекла. Запросите новую',
  'O link é inválido ou expirou. Solicite um novo', 'Der Link ist ungültig oder abgelaufen. Fordern Sie einen neuen an')
add('请输入正确的邮箱地址', 'Enter a valid email address', '正しいメールアドレスを入力してください', 'Saisissez une adresse e-mail valide',
  'Introduzca una dirección de correo válida', 'Введите корректный адрес электронной почты', 'Informe um endereço de e-mail válido', 'Geben Sie eine gültige E-Mail-Adresse ein')

// 成绩管理 / 成绩与档案设置
add('代码只能包含字母、数字、下划线和短横线（1–30 位）', 'Codes may contain only letters, numbers, underscores and hyphens (1–30 characters)',
  'コードは半角英数字・アンダースコア・ハイフンの 1～30 文字で入力してください', 'Le code ne peut contenir que des lettres, chiffres, traits de soulignement et tirets (1 à 30 caractères)',
  'El código solo puede contener letras, números, guiones bajos y guiones (1–30 caracteres)', 'Код может содержать только буквы, цифры, подчёркивания и дефисы (1–30 символов)',
  'O código pode conter apenas letras, números, sublinhados e hífens (1–30 caracteres)', 'Der Code darf nur Buchstaben, Zahlen, Unter- und Bindestriche enthalten (1–30 Zeichen)')
add('请填写名称', 'Enter a name', '名称を入力してください', 'Saisissez un nom', 'Introduzca un nombre', 'Введите название', 'Informe um nome', 'Geben Sie einen Namen ein')
add('名称最多 40 个字', 'Names can be at most 40 characters', '名称は 40 文字以内で入力してください', 'Le nom ne doit pas dépasser 40 caractères',
  'El nombre no puede superar los 40 caracteres', 'Название не может быть длиннее 40 символов', 'O nome deve ter no máximo 40 caracteres', 'Der Name darf höchstens 40 Zeichen lang sein')
add('满分必须是数字', 'Full mark must be a number', '満点は数値で入力してください', 'Le barème doit être un nombre', 'La nota máxima debe ser un número',
  'Максимальный балл должен быть числом', 'A nota máxima deve ser um número', 'Die Höchstpunktzahl muss eine Zahl sein')
add('满分必须大于 0', 'Full mark must be greater than 0', '満点は 0 より大きい値にしてください', 'Le barème doit être supérieur à 0', 'La nota máxima debe ser mayor que 0',
  'Максимальный балл должен быть больше 0', 'A nota máxima deve ser maior que 0', 'Die Höchstpunktzahl muss größer als 0 sein')
add('同一考试中的科目代码不能重复', 'Subject codes must be unique within an exam', '同じ試験内で科目コードを重複させることはできません',
  'Les codes de matière doivent être uniques dans un même examen', 'Los códigos de asignatura no pueden repetirse dentro de un examen',
  'Коды предметов в одном экзамене не должны повторяться', 'Os códigos de disciplina não podem se repetir no mesmo exame', 'Fachcodes dürfen innerhalb einer Prüfung nicht doppelt vorkommen')
add('同一模板中的科目代码不能重复', 'Subject codes must be unique within a template', '同じテンプレート内で科目コードを重複させることはできません',
  'Les codes de matière doivent être uniques dans un même modèle', 'Los códigos de asignatura no pueden repetirse dentro de una plantilla',
  'Коды предметов в одном шаблоне не должны повторяться', 'Os códigos de disciplina não podem se repetir no mesmo modelo', 'Fachcodes dürfen innerhalb einer Vorlage nicht doppelt vorkommen')
add('至少一个科目', 'At least one subject is required', '科目を 1 つ以上設定してください', 'Au moins une matière est requise', 'Se requiere al menos una asignatura',
  'Нужен хотя бы один предмет', 'É necessária pelo menos uma disciplina', 'Mindestens ein Fach ist erforderlich')
add('考试类型代码不能重复', 'Exam type codes must be unique', '試験種別のコードが重複しています', 'Les codes de type d’examen doivent être uniques',
  'Los códigos de tipo de examen no pueden repetirse', 'Коды типов экзаменов не должны повторяться', 'Os códigos de tipo de exame não podem se repetir', 'Codes von Prüfungsarten dürfen nicht doppelt vorkommen')
add('模板代码不能重复', 'Template codes must be unique', 'テンプレートのコードが重複しています', 'Les codes de modèle doivent être uniques',
  'Los códigos de plantilla no pueden repetirse', 'Коды шаблонов не должны повторяться', 'Os códigos de modelo não podem se repetir', 'Vorlagencodes dürfen nicht doppelt vorkommen')
add('以下考试类型已有学员成绩，不能删除（可设为隐藏）：{0}', 'These exam types have student results and cannot be deleted (hide them instead): {0}',
  '次の試験種別には学生の成績があるため削除できません（非表示にはできます）：{0}', 'Ces types d’examen ont des résultats d’élèves et ne peuvent pas être supprimés (masquez-les plutôt) : {0}',
  'Estos tipos de examen tienen resultados de estudiantes y no se pueden eliminar (puede ocultarlos): {0}', 'Эти типы экзаменов содержат результаты студентов и не могут быть удалены (их можно скрыть): {0}',
  'Estes tipos de exame têm resultados de alunos e não podem ser excluídos (oculte-os): {0}', 'Diese Prüfungsarten haben Schülerergebnisse und können nicht gelöscht werden (stattdessen ausblenden): {0}')
add('{0}「{1}」分数无效', '{0} “{1}”: invalid score', '{0}「{1}」の点数が無効です', '{0} « {1} » : note invalide', '{0} «{1}»: nota no válida',
  '{0} «{1}»: недопустимый балл', '{0} “{1}”: nota inválida', '{0} „{1}“: ungültige Punktzahl')
add('{0}「{1}」分数应在 0–{2} 之间', '{0} “{1}”: score must be between 0 and {2}', '{0}「{1}」の点数は 0～{2} の範囲で入力してください',
  '{0} « {1} » : la note doit être comprise entre 0 et {2}', '{0} «{1}»: la nota debe estar entre 0 y {2}', '{0} «{1}»: балл должен быть от 0 до {2}',
  '{0} “{1}”: a nota deve estar entre 0 e {2}', '{0} „{1}“: Die Punktzahl muss zwischen 0 und {2} liegen')
add('行业模板不存在', 'Industry preset not found', '業種別テンプレートが見つかりません', 'Modèle sectoriel introuvable', 'No se encuentra la plantilla por sector',
  'Отраслевой шаблон не найден', 'Modelo por segmento não encontrado', 'Branchenvorlage nicht gefunden')
add('科目代码不能重复', 'Subject codes must be unique', '科目コードが重複しています', 'Les codes de matière doivent être uniques', 'Los códigos de asignatura no pueden repetirse',
  'Коды предметов не должны повторяться', 'Os códigos de disciplina não podem se repetir', 'Fachcodes dürfen nicht doppelt vorkommen')
add('请填写考试名称', 'Enter the assessment name', '試験名を入力してください', 'Saisissez le nom de l’évaluation', 'Introduzca el nombre de la evaluación',
  'Введите название контрольной', 'Informe o nome da avaliação', 'Geben Sie den Namen der Prüfung ein')
add('请选择考试类别', 'Choose the assessment type', '試験区分を選択してください', 'Choisissez le type d’évaluation', 'Elija el tipo de evaluación',
  'Выберите тип контрольной', 'Escolha o tipo de avaliação', 'Wählen Sie die Art der Prüfung')
add('请选择考试日期', 'Choose the assessment date', '実施日を選択してください', 'Choisissez la date de l’évaluation', 'Elija la fecha de la evaluación',
  'Выберите дату контрольной', 'Escolha a data da avaliação', 'Wählen Sie das Datum der Prüfung')
add('考试类别不在可选范围内', 'The assessment type is not one of the available options', '試験区分が選択肢にありません', 'Ce type d’évaluation ne fait pas partie des options disponibles',
  'El tipo de evaluación no está entre las opciones disponibles', 'Такого типа контрольной нет среди доступных вариантов', 'O tipo de avaliação não está entre as opções disponíveis',
  'Diese Prüfungsart gehört nicht zu den verfügbaren Optionen')
add('请至少选择一项', 'Select at least one item', '1 つ以上選択してください', 'Sélectionnez au moins un élément', 'Seleccione al menos un elemento',
  'Выберите хотя бы один пункт', 'Selecione pelo menos um item', 'Wählen Sie mindestens einen Eintrag aus')
add('只能为本校区创建考试', 'You can only create assessments for your own campus', '自分の校舎の試験のみ作成できます', 'Vous ne pouvez créer des évaluations que pour votre site',
  'Solo puede crear evaluaciones para su propia sede', 'Можно создавать контрольные только для своего филиала', 'Você só pode criar avaliações para a sua unidade',
  'Sie können Prüfungen nur für Ihren eigenen Standort anlegen')
add('部分学员不存在或已删除', 'Some students do not exist or have been deleted', '一部の学生が存在しないか、削除されています', 'Certains élèves n’existent pas ou ont été supprimés',
  'Algunos estudiantes no existen o se han eliminado', 'Некоторые студенты не существуют или удалены', 'Alguns alunos não existem ou foram excluídos',
  'Einige Schüler existieren nicht oder wurden gelöscht')
add('考试不存在或未删除', 'The assessment does not exist or has not been deleted', '試験が存在しないか、削除されていません', 'L’évaluation n’existe pas ou n’a pas été supprimée',
  'La evaluación no existe o no se ha eliminado', 'Контрольная не существует или не была удалена', 'A avaliação não existe ou não foi excluída',
  'Die Prüfung existiert nicht oder wurde nicht gelöscht')
add('学员 {0} 不存在', 'Student {0} not found', '学生 {0} が見つかりません', 'Élève {0} introuvable', 'No se encuentra el estudiante {0}',
  'Студент {0} не найден', 'Aluno {0} não encontrado', 'Schüler {0} nicht gefunden')
add('考试不存在或无权查看', 'The assessment does not exist or you do not have permission to view it', '試験が存在しないか、閲覧する権限がありません',
  'L’évaluation n’existe pas ou vous n’avez pas le droit de la consulter', 'La evaluación no existe o no tiene permiso para verla',
  'Контрольная не существует или у вас нет прав на её просмотр', 'A avaliação não existe ou você não tem permissão para visualizá-la',
  'Die Prüfung existiert nicht oder Sie dürfen sie nicht ansehen')
add('没有录入成绩的权限', 'You do not have permission to enter scores', '成績を入力する権限がありません', 'Vous n’avez pas le droit de saisir des notes',
  'No tiene permiso para registrar notas', 'У вас нет прав на ввод оценок', 'Você não tem permissão para lançar notas', 'Sie haben keine Berechtigung, Noten zu erfassen')
add('{0}为必填项', '{0} is required', '{0}は必須項目です', '{0} est obligatoire', '{0} es obligatorio', 'Поле «{0}» обязательно', '{0} é obrigatório', '{0} ist ein Pflichtfeld')
add('考试类型「{0}」不存在，请先在「成绩与档案设置」中添加', 'Exam type “{0}” does not exist. Add it under “Grades & profile settings” first',
  '試験種別「{0}」が存在しません。先に「成績・学生情報設定」で追加してください', 'Le type d’examen « {0} » n’existe pas. Ajoutez-le d’abord dans « Paramètres des notes et des fiches »',
  'El tipo de examen «{0}» no existe. Añádalo primero en «Ajustes de calificaciones y fichas»', 'Тип экзамена «{0}» не существует. Сначала добавьте его в разделе «Настройки оценок и анкет»',
  'O tipo de exame “{0}” não existe. Adicione-o primeiro em “Configurações de notas e cadastro”', 'Die Prüfungsart „{0}“ existiert nicht. Fügen Sie sie zuerst unter „Noten- und Profileinstellungen“ hinzu')
add('{0} 最多录入 {1} 回', '{0}: up to {1} attempts can be recorded', '{0} は最大 {1} 回まで登録できます', '{0} : {1} sessions maximum',
  '{0}: se pueden registrar como máximo {1} convocatorias', '{0}: можно внести не более {1} попыток', '{0}: no máximo {1} tentativas', '{0}: höchstens {1} Versuche')
add('{0} 回数只能是 1~{1}', '{0}: attempt number must be between 1 and {1}', '{0} の回数は 1～{1} で入力してください', '{0} : le numéro de session doit être compris entre 1 et {1}',
  '{0}: el número de convocatoria debe estar entre 1 y {1}', '{0}: номер попытки должен быть от 1 до {1}', '{0}: o número da tentativa deve estar entre 1 e {1}',
  '{0}: Die Versuchsnummer muss zwischen 1 und {1} liegen')
add('{0} 第 {1} 回重复', '{0}: attempt {1} is duplicated', '{0} の第 {1} 回が重複しています', '{0} : la session {1} est en double', '{0}: la convocatoria {1} está duplicada',
  '{0}: попытка {1} повторяется', '{0}: a tentativa {1} está duplicada', '{0}: Versuch {1} ist doppelt vorhanden')
add('{0} 的等级「{1}」不在可选范围内', '{0}: level “{1}” is not one of the available options', '{0} のレベル「{1}」は選択肢にありません',
  '{0} : le niveau « {1} » ne fait pas partie des options disponibles', '{0}: el nivel «{1}» no está entre las opciones disponibles',
  '{0}: уровня «{1}» нет среди доступных вариантов', '{0}: o nível “{1}” não está entre as opções disponíveis', '{0}: Die Stufe „{1}“ gehört nicht zu den verfügbaren Optionen')
add('{0} 总分应在 0–{1} 之间', '{0}: total score must be between 0 and {1}', '{0} の合計点は 0～{1} の範囲で入力してください', '{0} : le total doit être compris entre 0 et {1}',
  '{0}: el total debe estar entre 0 y {1}', '{0}: общий балл должен быть от 0 до {1}', '{0}: a nota total deve estar entre 0 e {1}', '{0}: Die Gesamtpunktzahl muss zwischen 0 und {1} liegen')

// 学生端：我的课表
add('查询范围最长 62 天', 'The date range can be at most 62 days', '検索期間は最長 62 日です', 'La période ne peut pas dépasser 62 jours',
  'El intervalo no puede superar los 62 días', 'Период не может превышать 62 дня', 'O período pode ter no máximo 62 dias', 'Der Zeitraum darf höchstens 62 Tage umfassen')

// 只读（演示 / 审计）角色
add('当前账号为只读（演示）账号，不能修改数据', 'This is a read-only (demo) account and cannot change data', 'このアカウントは閲覧専用（デモ）のため、データを変更できません',
  'Ce compte est en lecture seule (démonstration) et ne peut pas modifier les données', 'Esta cuenta es de solo lectura (demostración) y no puede modificar datos',
  'Эта учётная запись доступна только для чтения (демо) и не может изменять данные', 'Esta conta é somente leitura (demonstração) e não pode alterar dados',
  'Dieses Konto ist schreibgeschützt (Demo) und kann keine Daten ändern')
add('系统内置角色不能设为只读', 'Built-in roles cannot be made read-only', '組み込みロールは閲覧専用にできません', 'Les rôles intégrés ne peuvent pas être mis en lecture seule',
  'Los roles integrados no pueden ser de solo lectura', 'Встроенные роли нельзя сделать доступными только для чтения', 'Funções integradas não podem ser somente leitura',
  'Integrierte Rollen können nicht schreibgeschützt werden')
add('设为只读后将没有有效的超级管理员', 'Making this role read-only would leave no effective super administrator', '閲覧専用にすると有効な特権管理者がいなくなります',
  'Mettre ce rôle en lecture seule ne laisserait aucun super administrateur effectif', 'Si este rol pasa a solo lectura, no quedará ningún superadministrador efectivo',
  'Если сделать роль доступной только для чтения, не останется действующих суперадминистраторов', 'Tornar esta função somente leitura deixaria o sistema sem superadministrador efetivo',
  'Wird diese Rolle schreibgeschützt, gibt es keinen wirksamen Superadministrator mehr')
add('该账号是最后一个有效的超级管理员，不能移除其超级管理员角色或为其添加只读角色',
  'This is the last effective super administrator; its super administrator role cannot be removed and a read-only role cannot be added',
  'このアカウントは最後の有効な特権管理者のため、特権管理者ロールの解除や閲覧専用ロールの追加はできません',
  'Ce compte est le dernier super administrateur effectif : impossible de retirer son rôle ou de lui ajouter un rôle en lecture seule',
  'Esta cuenta es el último superadministrador efectivo: no se puede quitar su rol ni añadirle un rol de solo lectura',
  'Это последний действующий суперадминистратор: нельзя снять его роль или добавить роль «только чтение»',
  'Esta conta é o último superadministrador efetivo: não é possível remover sua função nem adicionar uma função somente leitura',
  'Dies ist der letzte wirksame Superadministrator: Die Rolle kann nicht entfernt und keine Nur-Lesen-Rolle hinzugefügt werden')

// 数据范围（校区）校验与安全加固
add('只能操作本校区的数据', 'You can only work with data of your own campus', '自校舎のデータのみ操作できます', 'Vous ne pouvez agir que sur les données de votre site',
  'Solo puede operar con datos de su propia sede', 'Можно работать только с данными своего филиала', 'Você só pode operar dados da sua própria unidade',
  'Sie können nur Daten Ihres eigenen Standorts bearbeiten')
add('只能在本校区排课', 'You can only schedule lessons in your own campus', '自校舎でのみ授業を登録できます', 'Vous ne pouvez planifier des cours que sur votre site',
  'Solo puede programar clases en su propia sede', 'Занятия можно назначать только в своём филиале', 'Você só pode agendar aulas na sua própria unidade',
  'Unterricht kann nur am eigenen Standort geplant werden')
add('只能在本校区办理报名', 'You can only enroll students in your own campus', '自校舎でのみ入学手続きができます', 'Vous ne pouvez inscrire des élèves que sur votre site',
  'Solo puede matricular estudiantes en su propia sede', 'Зачислять студентов можно только в своём филиале', 'Você só pode matricular alunos na sua própria unidade',
  'Anmeldungen sind nur am eigenen Standort möglich')
add('无权把学员转到其他校区', 'You are not allowed to move the student to another campus', '学生を他の校舎へ移す権限がありません',
  'Vous n’êtes pas autorisé à transférer l’élève vers un autre site', 'No tiene permiso para trasladar al estudiante a otra sede',
  'Нет прав на перевод студента в другой филиал', 'Você não tem permissão para transferir o aluno para outra unidade',
  'Sie dürfen den Schüler nicht an einen anderen Standort verlegen')
add('该代码为保留字，请换一个', 'This code is reserved; please choose another', 'このコードは予約語です。別のコードにしてください', 'Ce code est réservé, veuillez en choisir un autre',
  'Este código está reservado; elija otro', 'Этот код зарезервирован, выберите другой', 'Este código é reservado; escolha outro', 'Dieser Code ist reserviert, bitte einen anderen wählen')
add('无权恢复其他校区的客户', 'You are not allowed to restore customers of another campus', '他の校舎の顧客を復元する権限がありません',
  'Vous n’êtes pas autorisé à restaurer les clients d’un autre site', 'No tiene permiso para restaurar clientes de otra sede',
  'Нет прав на восстановление клиентов другого филиала', 'Você não tem permissão para restaurar clientes de outra unidade',
  'Sie dürfen Kunden eines anderen Standorts nicht wiederherstellen')
add('学员 {0} 不在本次考试名单中，请先添加学员', 'Student {0} is not on the roster of this assessment; add the student first', '学生 {0} はこの試験の名簿にいません。先に学生を追加してください',
  'L’élève {0} ne figure pas dans la liste de cette évaluation ; ajoutez-le d’abord', 'El estudiante {0} no está en la lista de esta evaluación; añádalo primero',
  'Студента {0} нет в списке этой контрольной; сначала добавьте его', 'O aluno {0} não está na lista desta avaliação; adicione-o primeiro',
  'Schüler {0} steht nicht auf der Liste dieser Prüfung; bitte zuerst hinzufügen')
add('只能为本校区创建或修改考试', 'You can only create or edit assessments for your own campus', '自校舎の試験のみ作成・変更できます',
  'Vous ne pouvez créer ou modifier des évaluations que pour votre site', 'Solo puede crear o modificar evaluaciones de su propia sede',
  'Создавать и изменять контрольные можно только для своего филиала', 'Você só pode criar ou alterar avaliações da sua própria unidade',
  'Prüfungen können nur für den eigenen Standort angelegt oder geändert werden')
add('班课不存在，或不在您的数据范围内', 'The class does not exist or is outside your data scope', 'クラスが存在しないか、データ範囲外です',
  'La classe n’existe pas ou est hors de votre périmètre', 'El grupo no existe o está fuera de su ámbito de datos',
  'Группа не существует или находится вне вашей области данных', 'A turma não existe ou está fora do seu escopo de dados',
  'Die Klasse existiert nicht oder liegt außerhalb Ihres Datenbereichs')
add('关联班课不属于所选校区', 'The linked class does not belong to the selected campus', '関連付けたクラスは選択した校舎に属していません',
  'La classe associée n’appartient pas au site sélectionné', 'El grupo vinculado no pertenece a la sede seleccionada',
  'Связанная группа не относится к выбранному филиалу', 'A turma vinculada não pertence à unidade selecionada',
  'Die verknüpfte Klasse gehört nicht zum gewählten Standort')
add('部分学员不存在，或不在您的数据范围内', 'Some students do not exist or are outside your data scope', '一部の学生が存在しないか、データ範囲外です',
  'Certains élèves n’existent pas ou sont hors de votre périmètre', 'Algunos estudiantes no existen o están fuera de su ámbito de datos',
  'Некоторые студенты не существуют или находятся вне вашей области данных', 'Alguns alunos não existem ou estão fora do seu escopo de dados',
  'Einige Schüler existieren nicht oder liegen außerhalb Ihres Datenbereichs')
add('只能为本人任课的班级排课', 'You can only schedule lessons for classes you teach', '自分が担当するクラスの授業のみ登録できます',
  'Vous ne pouvez planifier des cours que pour vos propres classes', 'Solo puede programar clases para los grupos que imparte',
  'Занятия можно назначать только для групп, которые вы ведёте', 'Você só pode agendar aulas para as turmas que leciona',
  'Unterricht kann nur für eigene Klassen geplant werden')
add('一次最多选择 400 个日期', 'You can select at most 400 dates at a time', '一度に選択できる日付は 400 件までです', 'Vous pouvez sélectionner 400 dates au maximum à la fois',
  'Puede seleccionar como máximo 400 fechas a la vez', 'За один раз можно выбрать не более 400 дат', 'Você pode selecionar no máximo 400 datas por vez',
  'Es können höchstens 400 Termine auf einmal gewählt werden')
add('一次最多添加 30 个时间段', 'You can add at most 30 time slots at a time', '一度に追加できる時間帯は 30 件までです', 'Vous pouvez ajouter 30 créneaux au maximum à la fois',
  'Puede añadir como máximo 30 franjas a la vez', 'За один раз можно добавить не более 30 интервалов', 'Você pode adicionar no máximo 30 horários por vez',
  'Es können höchstens 30 Zeitfenster auf einmal hinzugefügt werden')
add('无权把该客户转为学员', 'You are not allowed to convert this customer into a student', 'この顧客を学生に切り替える権限がありません',
  'Vous n’êtes pas autorisé à convertir ce client en élève', 'No tiene permiso para convertir este cliente en estudiante',
  'Нет прав на перевод этого клиента в студенты', 'Você não tem permissão para converter este cliente em aluno',
  'Sie dürfen diesen Kunden nicht in einen Schüler umwandeln')
add('只有超级管理员可以修改超级管理员账号', 'Only super administrators can edit super administrator accounts', '特権管理者アカウントを変更できるのは特権管理者のみです',
  'Seuls les super administrateurs peuvent modifier les comptes de super administrateur', 'Solo los superadministradores pueden modificar cuentas de superadministrador',
  'Изменять учётные записи суперадминистраторов могут только суперадминистраторы', 'Somente superadministradores podem editar contas de superadministrador',
  'Nur Superadministratoren können Superadministrator-Konten bearbeiten')

// 可管理校区 / 细分权限
add('没有排班课的权限，班课请由教务安排', 'You are not allowed to schedule group lessons; please ask the academic office', '集団授業を登録する権限がありません。教務に依頼してください',
  'Vous n’êtes pas autorisé à planifier des cours collectifs ; adressez-vous à l’administration', 'No tiene permiso para programar clases grupales; solicítelo a coordinación',
  'Нет прав на назначение групповых занятий; обратитесь в учебную часть', 'Você não tem permissão para agendar aulas em grupo; peça à secretaria',
  'Keine Berechtigung, Gruppenunterricht zu planen; bitte an die Verwaltung wenden')
add('可管理校区中包含不存在的校区', 'The managed campuses include one that does not exist', '管理できる校舎に存在しない校舎が含まれています',
  'Les sites gérés contiennent un site inexistant', 'Las sedes gestionadas incluyen una que no existe',
  'Среди управляемых филиалов есть несуществующий', 'As unidades gerenciadas incluem uma que não existe',
  'Unter den verwalteten Standorten ist einer, der nicht existiert')
add('只能指定自己可管理范围内的校区', 'You can only assign campuses that you manage yourself', '自分が管理できる範囲の校舎のみ指定できます',
  'Vous ne pouvez attribuer que des sites que vous gérez vous-même', 'Solo puede asignar sedes que usted mismo gestiona',
  'Можно назначать только филиалы, которыми вы управляете сами', 'Você só pode atribuir unidades que você mesmo gerencia',
  'Sie können nur Standorte zuweisen, die Sie selbst verwalten')

// 货币 / 单位
add('请选择货币', 'Please choose a currency', '通貨を選択してください', 'Veuillez choisir une devise', 'Elija una moneda', 'Выберите валюту', 'Escolha uma moeda', 'Bitte eine Währung wählen')
add('货币文字最多 12 个字', 'The currency text can be at most 12 characters', '通貨の文字は 12 文字までです', 'Le texte de la devise est limité à 12 caractères',
  'El texto de la moneda admite como máximo 12 caracteres', 'Текст валюты — не более 12 символов', 'O texto da moeda pode ter no máximo 12 caracteres', 'Der Währungstext darf höchstens 12 Zeichen lang sein')
add('请选择教室', 'Please select a room', '教室を選択してください', 'Veuillez choisir une salle', 'Seleccione un aula', 'Выберите аудиторию', 'Selecione uma sala', 'Bitte einen Raum auswählen')
add('请先填写课堂记录，再确认课时', 'Fill in the lesson record before confirming', '授業記録を入力してから確認してください', 'Remplissez le compte rendu de séance avant de confirmer', 'Complete el registro de clase antes de confirmar', 'Сначала заполните запись урока, затем подтвердите', 'Preencha o registro da aula antes de confirmar', 'Bitte zuerst das Unterrichtsprotokoll ausfüllen, dann bestätigen')
add('老师还没有填写课堂记录，暂时不能确认，请联系老师', 'The teacher has not filled in the lesson record yet, so it cannot be confirmed; please contact the teacher', '講師がまだ授業記録を入力していないため確認できません。講師にお問い合わせください', 'L’enseignant n’a pas encore rempli le compte rendu ; confirmation impossible pour le moment, contactez-le', 'El profesor aún no ha completado el registro de clase; no se puede confirmar por ahora, contáctelo', 'Преподаватель ещё не заполнил запись урока, подтверждение пока невозможно; свяжитесь с преподавателем', 'O professor ainda não preencheu o registro da aula; não é possível confirmar agora, fale com o professor', 'Die Lehrkraft hat das Unterrichtsprotokoll noch nicht ausgefüllt; Bestätigung derzeit nicht möglich, bitte wenden Sie sich an die Lehrkraft')
add('该功能暂未开放', 'This feature is not available', 'この機能は現在利用できません', 'Cette fonction n’est pas disponible', 'Esta función no está disponible', 'Эта функция недоступна', 'Este recurso não está disponível', 'Diese Funktion ist nicht verfügbar')
add('请填写打印页数', 'Please enter the number of pages to print', '印刷ページ数を入力してください', 'Veuillez indiquer le nombre de pages à imprimer', 'Indique el número de páginas a imprimir', 'Укажите количество страниц для печати', 'Informe o número de páginas a imprimir', 'Bitte die Anzahl der zu druckenden Seiten angeben')
add('至少选择一种文件格式', 'Select at least one file format', 'ファイル形式を1つ以上選択してください', 'Sélectionnez au moins un format de fichier', 'Seleccione al menos un formato de archivo', 'Выберите хотя бы один формат файла', 'Selecione pelo menos um formato de arquivo', 'Bitte mindestens ein Dateiformat auswählen')
add('首页板块不能重复', 'Home sections cannot be repeated', 'ホームのセクションは重複できません', 'Les sections de l’accueil ne peuvent pas être répétées', 'Las secciones del inicio no pueden repetirse', 'Разделы главной страницы не должны повторяться', 'As seções da página inicial não podem se repetir', 'Startseiten-Bereiche dürfen nicht doppelt vorkommen')
// 自定义档案字段
add('{0}不在可选范围内', '{0} is not among the available options', '{0}が選択肢に含まれていません', '{0} ne fait pas partie des options disponibles', '{0} no está entre las opciones disponibles', 'Значение поля «{0}» недопустимо', '{0} não está entre as opções disponíveis', '{0} ist keine verfügbare Option')
add('{0}必须是数字', '{0} must be a number', '{0}は数値で入力してください', '{0} doit être un nombre', '{0} debe ser un número', 'Поле «{0}» должно быть числом', '{0} deve ser um número', '{0} muss eine Zahl sein')
add('{0}的日期格式应为 YYYY-MM-DD', '{0} must be a date in YYYY-MM-DD format', '{0}は YYYY-MM-DD 形式で入力してください', '{0} doit être une date au format AAAA-MM-JJ', '{0} debe ser una fecha con formato AAAA-MM-DD', 'Поле «{0}» должно быть датой в формате ГГГГ-ММ-ДД', '{0} deve ser uma data no formato AAAA-MM-DD', '{0} muss ein Datum im Format JJJJ-MM-TT sein')
add('字段代码只能是小写字母开头的字母、数字、下划线（最多 30 位）', 'Field codes must start with a lowercase letter and use only letters, digits and underscores (up to 30)', '項目コードは小文字で始まる英数字とアンダースコア（30 文字以内）にしてください', 'Le code doit commencer par une minuscule et ne contenir que lettres, chiffres et tirets bas (30 max.)', 'El código debe empezar por minúscula y usar solo letras, números y guiones bajos (máx. 30)', 'Код поля должен начинаться со строчной буквы и содержать только буквы, цифры и подчёркивания (до 30)', 'O código deve começar com letra minúscula e usar apenas letras, números e sublinhados (até 30)', 'Feldcodes müssen mit einem Kleinbuchstaben beginnen und dürfen nur Buchstaben, Ziffern und Unterstriche enthalten (max. 30)')
add('请填写字段名称', 'Please enter a field name', '項目名を入力してください', 'Veuillez saisir le nom du champ', 'Indique el nombre del campo', 'Укажите название поля', 'Informe o nome do campo', 'Bitte einen Feldnamen eingeben')
add('下拉字段至少需要一个选项', 'A dropdown field needs at least one option', 'プルダウン項目には選択肢が 1 つ以上必要です', 'Une liste doit avoir au moins une option', 'Un campo de lista necesita al menos una opción', 'Для списка нужен хотя бы один вариант', 'Um campo de lista precisa de pelo menos uma opção', 'Ein Auswahlfeld braucht mindestens eine Option')
add('自定义字段代码不能重复', 'Custom field codes must be unique', 'カスタム項目のコードは重複できません', 'Les codes des champs personnalisés doivent être uniques', 'Los códigos de los campos personalizados no pueden repetirse', 'Коды своих полей не должны повторяться', 'Os códigos dos campos personalizados não podem se repetir', 'Codes eigener Felder dürfen nicht doppelt vorkommen')

// 题库与测验、签到签退、工资规则
add('无法识别的题库格式：需要 { "questions": [...] } 或「EJU 单词工具」的试卷 JSON', 'Unknown question bank format. Expected { "questions": [...] } or quiz JSON from EJU Vocabulary Tool', '問題集の形式を認識できません。{ "questions": [...] } または「EJU単語ツール」の試験問題の JSON が必要です', 'Format de banque de questions inconnu. Utilisez { "questions": [...] } ou un sujet au format JSON issu de EJU Vocabulary Tool', 'Formato de banco de preguntas desconocido. Use { "questions": [...] } o un examen en JSON de EJU Vocabulary Tool', 'Неизвестный формат банка вопросов. Нужен { "questions": [...] } или тест в формате JSON из EJU Vocabulary Tool', 'Formato de banco de questões desconhecido. Use { "questions": [...] } ou uma prova em JSON do EJU Vocabulary Tool', 'Unbekanntes Fragenbankformat. Verwenden Sie { "questions": [...] } oder eine Prüfung im JSON-Format aus EJU Vocabulary Tool')
add('一次最多导入 3000 道题，请分批导入', 'Import up to 3000 questions at a time. Please split the import into batches', '一度にインポートできるのは3000問までです。複数回に分けてください', 'Importez les questions par lots de 3000 maximum', 'Importe las preguntas en lotes de hasta 3000', 'Импортируйте вопросы партиями не более 3000 за раз', 'Importe as questões em lotes de até 3000', 'Bitte importieren Sie die Fragen in Gruppen von höchstens 3000')
add('无法读取这个 Excel 文件，请使用 .xlsx 格式', 'Cannot read this Excel file. Please use .xlsx format', 'この Excel ファイルを読み込めません。.xlsx 形式を使用してください', 'Impossible de lire ce fichier Excel. Utilisez le format .xlsx', 'No se puede leer este archivo de Excel. Use el formato .xlsx', 'Не удалось прочитать файл Excel. Используйте формат .xlsx', 'Não foi possível ler este arquivo do Excel. Use o formato .xlsx', 'Diese Excel-Datei kann nicht gelesen werden. Bitte das Format .xlsx verwenden')
add('Excel 文件里没有工作表', 'The Excel file has no worksheets', 'Excel ファイルにワークシートがありません', 'Le fichier Excel ne contient aucune feuille', 'El archivo de Excel no contiene hojas', 'В файле Excel нет листов', 'O arquivo do Excel não contém planilhas', 'Die Excel-Datei enthält keine Arbeitsblätter')
add('第一行需要「题型」「题干」等列名，请使用模板', 'The first row needs headers such as “Question type” and “Question text”. Please use the template', '1行目に「問題形式」「問題文」などの列名が必要です。テンプレートを使用してください', 'La première ligne doit contenir des en-têtes comme « Type de question » et « Énoncé ». Utilisez le modèle', 'La primera fila debe incluir encabezados como «Tipo de pregunta» y «Enunciado». Use la plantilla', 'В первой строке нужны заголовки «Тип вопроса», «Текст вопроса» и другие. Используйте шаблон', 'A primeira linha deve incluir cabeçalhos como “Tipo de questão” e “Enunciado”. Use o modelo', 'Die erste Zeile muss Spaltennamen wie „Fragetyp“ und „Fragetext“ enthalten. Bitte die Vorlage verwenden')
add('Excel 里没有读到题目', 'No questions found in the Excel file', 'Excel ファイルに問題が見つかりません', 'Aucune question trouvée dans le fichier Excel', 'No se encontraron preguntas en el archivo de Excel', 'В файле Excel не найдено вопросов', 'Nenhuma questão encontrada no arquivo do Excel', 'Keine Fragen in der Excel-Datei gefunden')
add('测验不存在', 'Quiz not found', '小テストが見つかりません', 'Quiz introuvable', 'No se encontró el cuestionario', 'Тест не найден', 'Questionário não encontrado', 'Quiz nicht gefunden')
add('请填写测验名称', 'Please enter a quiz name', '小テスト名を入力してください', 'Veuillez saisir le nom du quiz', 'Indique el nombre del cuestionario', 'Укажите название теста', 'Informe o nome do questionário', 'Bitte einen Quiznamen eingeben')
add('题目不存在', 'Question not found', '問題が見つかりません', 'Question introuvable', 'No se encontró la pregunta', 'Вопрос не найден', 'Questão não encontrada', 'Frage nicht gefunden')
add('共用材料不存在', 'Shared material not found', '共通資料が見つかりません', 'Document commun introuvable', 'No se encontró el material compartido', 'Общий материал не найден', 'Material compartilhado não encontrado', 'Gemeinsames Material nicht gefunden')
add('请上传 .xlsx 格式的 Excel 文件', 'Please upload an Excel file in .xlsx format', '.xlsx 形式の Excel ファイルをアップロードしてください', 'Veuillez importer un fichier Excel au format .xlsx', 'Suba un archivo de Excel en formato .xlsx', 'Загрузите файл Excel в формате .xlsx', 'Envie um arquivo do Excel no formato .xlsx', 'Bitte eine Excel-Datei im Format .xlsx hochladen')
add('只能为可管理的校区创建测验', 'You can only create quizzes for campuses you manage', '管理権限のある校舎にのみ小テストを作成できます', 'Vous ne pouvez créer des quiz que pour les sites que vous gérez', 'Solo puede crear cuestionarios para los centros que administra', 'Можно создавать тесты только для филиалов, которыми вы управляете', 'Você só pode criar questionários para as unidades que gerencia', 'Sie können nur für Standorte, die Sie verwalten, Quizze erstellen')
add('只能选择可管理的校区', 'You can only select campuses you manage', '管理権限のある校舎のみ選択できます', 'Vous ne pouvez sélectionner que les sites que vous gérez', 'Solo puede seleccionar centros que administra', 'Можно выбрать только филиалы, которыми вы управляете', 'Você só pode selecionar unidades que gerencia', 'Sie können nur Standorte auswählen, die Sie verwalten')
add('只能选择这份测验指派的班课', 'You can only select a class this quiz is assigned to', 'この小テストの配信先に指定されたクラスのみ選択できます', 'Vous ne pouvez sélectionner qu’une classe à laquelle ce quiz a été attribué', 'Solo puede seleccionar una clase a la que se haya asignado este cuestionario', 'Можно выбрать только группу, которой назначен этот тест', 'Você só pode selecionar uma turma à qual este questionário foi atribuído', 'Sie können nur eine Klasse auswählen, der dieses Quiz zugewiesen ist')
add('截止时间必须晚于开始时间', 'The deadline must be after the start time', '締切は開始日時より後にしてください', 'La date limite doit être postérieure au début', 'El plazo debe vencer después de la hora de inicio', 'Срок сдачи должен быть позже времени начала', 'O prazo deve terminar após o horário de início', 'Die Abgabefrist muss nach dem Startzeitpunkt liegen')
add('同一道题不能重复加入', 'You can’t add the same question twice', '同じ問題を複数回追加することはできません', 'Impossible d’ajouter deux fois la même question', 'No se puede añadir la misma pregunta dos veces', 'Нельзя добавить один и тот же вопрос дважды', 'Não é possível adicionar a mesma questão duas vezes', 'Dieselbe Frage kann nur einmal hinzugefügt werden')
add('有题目不存在或已删除', 'Some questions are missing or have been deleted', '存在しないか削除された問題があります', 'Certaines questions sont introuvables ou ont été supprimées', 'Faltan algunas preguntas o se han eliminado', 'Некоторые вопросы не найдены или удалены', 'Algumas questões não foram encontradas ou foram excluídas', 'Einige Fragen fehlen oder wurden gelöscht')
add('测验里还没有题目', 'This quiz has no questions yet', 'この小テストにはまだ問題がありません', 'Ce quiz ne contient pas encore de questions', 'Este cuestionario aún no tiene preguntas', 'В тесте пока нет вопросов', 'Este questionário ainda não tem questões', 'Dieses Quiz enthält noch keine Fragen')
add('已有人作答，不能退回草稿；可以结束测验', 'Someone has started the quiz. You can end it, but you can’t revert it to a draft', 'すでに解答を始めた人がいるため、下書きには戻せません。小テストを終了することはできます', 'Quelqu’un a commencé le quiz. Vous pouvez le clôturer, mais plus le remettre en brouillon', 'Alguien ya inició el cuestionario. Puede cerrarlo, pero no volver a convertirlo en borrador', 'Тест уже начали проходить. Его можно завершить, но нельзя вернуть в черновики', 'Alguém já iniciou o questionário. Você pode encerrá-lo, mas não pode voltar ao rascunho', 'Das Quiz wurde bereits begonnen. Sie können es beenden, aber nicht mehr auf „Entwurf“ zurücksetzen')
add('作答记录不存在', 'Attempt not found', '解答記録が見つかりません', 'Tentative introuvable', 'No se encontró el intento', 'Попытка не найдена', 'Tentativa não encontrada', 'Versuch nicht gefunden')
add('需要「成绩管理：创建 / 编辑考试」权限', 'The “Grade management: Create / edit exams” permission is required', '「成績管理：試験の作成 / 編集」権限が必要です', 'L’autorisation « Gestion des notes : créer / modifier des examens » est requise', 'Se requiere el permiso «Gestión de calificaciones: crear / editar exámenes»', 'Требуется право «Управление оценками: создание / редактирование экзаменов»', 'É necessária a permissão “Gestão de notas: criar / editar provas”', 'Die Berechtigung „Notenverwaltung: Prüfungen erstellen / bearbeiten“ ist erforderlich')
add('作答次数已用完', 'You’ve used all your attempts', '解答回数の上限に達しました', 'Vous avez utilisé toutes vos tentatives', 'Ha agotado todos los intentos', 'Все попытки исчерпаны', 'Você usou todas as tentativas', 'Sie haben alle Versuche aufgebraucht')
add('自由练习暂未开放', 'Free practice isn’t available yet', '自由練習はまだ利用できません', 'L’entraînement libre n’est pas encore disponible', 'La práctica libre aún no está disponible', 'Свободная тренировка пока недоступна', 'A prática livre ainda não está disponível', 'Freies Üben ist noch nicht verfügbar')
add('测验不存在或链接已失效', 'Quiz not found or link no longer valid', '小テストが見つからないか、リンクが無効です', 'Quiz introuvable ou lien expiré', 'No se encontró el cuestionario o el enlace ya no es válido', 'Тест не найден или ссылка недействительна', 'Questionário não encontrado ou link inválido', 'Quiz nicht gefunden oder Link nicht mehr gültig')
add('作答记录不存在或已过期', 'Attempt not found or expired', '解答記録が見つからないか、有効期限が切れています', 'Tentative introuvable ou expirée', 'No se encontró el intento o ha caducado', 'Попытка не найдена или срок её действия истёк', 'Tentativa não encontrada ou expirada', 'Versuch nicht gefunden oder abgelaufen')
add('验证失败', 'Verification failed', '認証に失敗しました', 'Échec de la vérification', 'Error de verificación', 'Проверка не пройдена', 'Falha na verificação', 'Überprüfung fehlgeschlagen')
add('请填写联系方式', 'Please enter your contact details', '連絡先を入力してください', 'Veuillez indiquer vos coordonnées', 'Indique sus datos de contacto', 'Укажите контактные данные', 'Informe seus dados de contato', 'Bitte Ihre Kontaktdaten eingeben')
add('请先阅读并同意个人信息的使用说明', 'Please read and accept the notice on how we use your personal information first', '先に個人情報の利用に関する説明を読み、同意してください', 'Veuillez d’abord lire et accepter les conditions d’utilisation de vos données personnelles', 'Primero lea y acepte las condiciones de uso de sus datos personales', 'Сначала ознакомьтесь с условиями использования персональных данных и примите их', 'Primeiro, leia e aceite os termos de uso dos seus dados pessoais', 'Bitte lesen Sie zuerst die Hinweise zur Verwendung Ihrer personenbezogenen Daten und stimmen Sie ihnen zu')
add('文件不存在', 'File not found', 'ファイルが見つかりません', 'Fichier introuvable', 'No se encontró el archivo', 'Файл не найден', 'Arquivo não encontrado', 'Datei nicht gefunden')
add('文件地址无效', 'Invalid file URL', 'ファイルのURLが無効です', 'URL du fichier non valide', 'La URL del archivo no es válida', 'Неверный адрес файла', 'URL do arquivo inválida', 'Ungültige Datei-URL')
add('请填写题干', 'Please enter the question text', '問題文を入力してください', 'Veuillez saisir l’énoncé de la question', 'Indique el enunciado de la pregunta', 'Введите текст вопроса', 'Informe o enunciado da questão', 'Bitte den Fragetext eingeben')
add('请填写材料标题', 'Please enter a title for the material', '資料のタイトルを入力してください', 'Veuillez saisir le titre du document', 'Indique el título del material', 'Введите название материала', 'Informe o título do material', 'Bitte einen Titel für das Material eingeben')
add('判断题请选择「正确」或「错误」', 'Select “True” or “False” for a true/false question', '正誤問題では「正しい」か「誤り」を選択してください', 'Pour une question vrai/faux, choisissez « Vrai » ou « Faux »', 'En las preguntas de verdadero o falso, elija «Verdadero» o «Falso»', 'Для вопроса типа «Верно/неверно» выберите «Верно» или «Неверно»', 'Para questões de verdadeiro ou falso, selecione “Verdadeiro” ou “Falso”', 'Bitte bei Richtig/Falsch-Fragen „Richtig“ oder „Falsch“ wählen')
add('填空题至少填写一个可接受的答案', 'Enter at least one acceptable answer for a fill-in-the-blank question', '穴埋め問題には正解として認める解答を1つ以上入力してください', 'Pour une question à trous, saisissez au moins une réponse acceptée', 'Indique al menos una respuesta válida para la pregunta de completar espacios', 'Укажите хотя бы один допустимый ответ для вопроса с пропусками', 'Informe pelo menos uma resposta aceita para a questão de preencher lacunas', 'Bitte bei Lückentexten mindestens eine zulässige Antwort eingeben')
add('至少需要两个选项', 'At least two options are required', '選択肢は2つ以上必要です', 'Au moins deux choix sont requis', 'Se necesitan al menos dos opciones', 'Нужно не менее двух вариантов', 'São necessárias pelo menos duas opções', 'Mindestens zwei Optionen sind erforderlich')
add('选项内容不能为空', 'Option text can’t be empty', '選択肢の内容を入力してください', 'Le texte d’un choix ne peut pas être vide', 'El texto de la opción no puede estar vacío', 'Текст варианта не может быть пустым', 'O texto da opção não pode ficar em branco', 'Der Optionstext darf nicht leer sein')
add('排序题的正确顺序必须包含全部选项且不重复', 'The correct order must include every option exactly once', '並べ替え問題の正解には、すべての選択肢を1回ずつ含めてください', 'L’ordre correct doit inclure chaque choix une seule fois', 'El orden correcto debe incluir cada opción exactamente una vez', 'В правильном порядке каждый вариант должен встречаться ровно один раз', 'A ordem correta deve incluir cada opção exatamente uma vez', 'In der richtigen Reihenfolge muss jede Option genau einmal vorkommen')
add('正确答案必须是已有的选项', 'The correct answer must be one of the existing options', '正解は既存の選択肢から選んでください', 'La bonne réponse doit figurer parmi les choix proposés', 'La respuesta correcta debe ser una de las opciones existentes', 'Правильный ответ должен быть одним из предложенных вариантов', 'A resposta correta deve ser uma das opções existentes', 'Die richtige Antwort muss eine der vorhandenen Optionen sein')
add('单选题请选择一个正确答案', 'Select exactly one correct answer for a single-choice question', '単一選択問題では正解を1つ選んでください', 'Pour une question à choix unique, sélectionnez une seule bonne réponse', 'En las preguntas de respuesta única, seleccione una sola respuesta correcta', 'Для вопроса с одним ответом выберите один правильный вариант', 'Para questões de resposta única, selecione uma única resposta correta', 'Bitte bei Einfachauswahl genau eine richtige Antwort wählen')
add('多选题至少选择一个正确答案', 'Select at least one correct answer for a multiple-selection question', '複数選択問題では正解を1つ以上選んでください', 'Pour une question à choix multiples, sélectionnez au moins une bonne réponse', 'En las preguntas de respuesta múltiple, seleccione al menos una respuesta correcta', 'Для вопроса с несколькими ответами выберите хотя бы один правильный вариант', 'Para questões de múltipla seleção, escolha pelo menos uma resposta correta', 'Bitte bei Mehrfachauswahl mindestens eine richtige Antwort wählen')
add('作答格式不正确', 'Invalid answer format', '解答形式が正しくありません', 'Format de réponse incorrect', 'Formato de respuesta incorrecto', 'Неверный формат ответа', 'Formato de resposta inválido', 'Ungültiges Antwortformat')
add('没有可出的题目', 'No questions available for this quiz', '出題できる問題がありません', 'Aucune question disponible pour ce quiz', 'No hay preguntas disponibles para este cuestionario', 'Нет доступных вопросов для теста', 'Não há questões disponíveis para este questionário', 'Keine Fragen für dieses Quiz verfügbar')
add('没有符合条件的练习题', 'No practice questions match your criteria', '条件に合う練習問題がありません', 'Aucune question d’entraînement ne correspond à vos critères', 'Ninguna pregunta de práctica cumple los criterios', 'Нет тренировочных вопросов по заданным условиям', 'Nenhuma questão de prática atende aos critérios', 'Keine Übungsfragen entsprechen den Kriterien')
add('没有可以重练的错题', 'No wrong answers to retry', '解き直せる不正解の問題がありません', 'Aucune question à reprendre après une erreur', 'No hay preguntas falladas para volver a intentar', 'Нет вопросов с ошибками для повторной тренировки', 'Não há questões erradas para refazer', 'Keine falsch beantworteten Fragen zum Wiederholen')
add('已交卷，不能再修改', 'You’ve submitted the quiz and can no longer make changes', '提出済みのため、変更できません', 'Vous avez rendu le quiz et ne pouvez plus le modifier', 'Ya ha entregado el cuestionario y no puede modificarlo', 'Тест уже сдан, изменения невозможны', 'Você já enviou o questionário e não pode mais alterá-lo', 'Das Quiz wurde bereits abgegeben und kann nicht mehr geändert werden')
add('已超过作答时间', 'Time’s up for this attempt', '解答時間が終了しました', 'Le temps imparti est écoulé', 'Se ha agotado el tiempo para responder', 'Время на выполнение теста истекло', 'O tempo para responder acabou', 'Die Bearbeitungszeit ist abgelaufen')
add('还没有交卷，不能批改', 'You can’t grade this attempt until it’s submitted', 'まだ提出されていないため、採点できません', 'Impossible de noter cette tentative avant sa remise', 'No se puede calificar el intento hasta que se entregue', 'Нельзя оценить работу до её сдачи', 'Não é possível avaliar a tentativa antes do envio', 'Eine Bewertung ist erst nach der Abgabe möglich')
add('只能批改主观题', 'Only essay questions can be graded', '採点できるのは記述問題のみです', 'Seules les questions à réponse rédigée peuvent être notées', 'Solo se pueden calificar las preguntas de desarrollo', 'Можно оценивать только вопросы с развёрнутым ответом', 'Só é possível corrigir questões discursivas', 'Nur Freitextfragen können bewertet werden')
add('得分必须在 0 到 {0} 之间', 'The score must be between 0 and {0}', '得点は0から{0}までの範囲で入力してください', 'La note doit être comprise entre 0 et {0}', 'La puntuación debe estar entre 0 y {0}', 'Количество баллов должно быть от 0 до {0}', 'A pontuação deve estar entre 0 e {0}', 'Die Punktzahl muss zwischen 0 und {0} liegen')
add('这段音频的播放次数已用完', 'You’ve reached the playback limit for this audio clip', 'この音声の再生回数が上限に達しました', 'Vous avez atteint la limite d’écoutes de cet extrait audio', 'Ha alcanzado el límite de reproducciones de este audio', 'Лимит прослушиваний этой аудиозаписи исчерпан', 'Você atingiu o limite de reproduções deste áudio', 'Sie haben die maximale Anzahl an Wiedergaben für diesen Audioclip erreicht')
add('请完成验证', 'Please complete the verification check', '認証を完了してください', 'Veuillez effectuer la vérification', 'Complete la verificación', 'Пройдите проверку', 'Conclua a verificação', 'Bitte die Überprüfung abschließen')
add('验证无效，请刷新页面', 'Invalid verification. Please refresh the page', '認証が無効です。ページを再読み込みしてください', 'Vérification non valide. Actualisez la page', 'Verificación no válida. Actualice la página', 'Проверка недействительна. Обновите страницу', 'Verificação inválida. Atualize a página', 'Überprüfung ungültig. Bitte die Seite neu laden')
add('验证已过期，请刷新页面', 'Verification expired. Please refresh the page', '認証の有効期限が切れました。ページを再読み込みしてください', 'La vérification a expiré. Actualisez la page', 'La verificación ha caducado. Actualice la página', 'Срок действия проверки истёк. Обновите страницу', 'A verificação expirou. Atualize a página', 'Überprüfung abgelaufen. Bitte die Seite neu laden')
add('验证答案不正确', 'Incorrect answer to the verification check', '認証の答えが正しくありません', 'Réponse incorrecte à la question de vérification', 'Respuesta de verificación incorrecta', 'Неверный ответ на проверочный вопрос', 'Resposta de verificação incorreta', 'Falsche Antwort auf die Prüffrage')
add('操作太频繁，请稍后再试', 'Too many requests. Please try again later', '操作が多すぎます。しばらくしてからもう一度お試しください', 'Trop de requêtes. Réessayez plus tard', 'Demasiadas solicitudes. Vuelva a intentarlo más tarde', 'Слишком много запросов. Повторите попытку позже', 'Muitas solicitações. Tente novamente mais tarde', 'Zu viele Anfragen. Bitte später erneut versuchen')
add('还没有学员交卷（或还有主观题没批改完）', 'No students have submitted the quiz yet (or some essay questions still need grading)', 'まだ提出した学生がいないか、未採点の記述問題があります', 'Aucun élève n’a encore rendu le quiz (ou il reste des réponses rédigées à noter)', 'Ningún estudiante ha entregado el cuestionario todavía (o quedan preguntas de desarrollo por calificar)', 'Пока никто из студентов не сдал тест (или ещё не все развёрнутые ответы оценены)', 'Nenhum aluno enviou o questionário ainda (ou ainda há questões discursivas para corrigir)', 'Noch niemand hat das Quiz abgegeben (oder es sind noch Freitextantworten zu bewerten)')
add('未开启老师签到签退（业务规则）', 'Teacher check-in and check-out are disabled in Business Rules', '業務ルールで講師の授業開始・終了打刻が無効になっています', 'Le pointage d’arrivée et de départ des enseignants est désactivé dans les règles de gestion', 'El registro de entrada y salida de docentes está desactivado en las reglas de negocio', 'Регистрация прихода и ухода преподавателей отключена в бизнес-правилах', 'O registro de entrada e saída de professores está desativado nas regras de negócio', 'Die An- und Abmeldung für Lehrkräfte ist in den Geschäftsregeln deaktiviert')
add('只能为自己的课签到', 'You can only check in for your own lessons', '自分が担当する授業でのみ開始打刻ができます', 'Vous ne pouvez pointer votre arrivée que pour vos propres cours', 'Solo puede registrar su entrada en las clases que imparte', 'Можно отмечать приход только на свои занятия', 'Você só pode registrar a entrada nas aulas que ministra', 'Sie können sich nur für Ihren eigenen Unterricht anmelden')
add('课次已取消', 'This lesson has been canceled', 'この授業はキャンセルされました', 'Cette séance a été annulée', 'Se ha cancelado esta clase', 'Занятие отменено', 'Esta aula foi cancelada', 'Diese Unterrichtsstunde wurde abgesagt')
add('已经签到过了', 'You’ve already checked in', 'すでに開始打刻済みです', 'Vous avez déjà pointé votre arrivée', 'Ya ha registrado su entrada', 'Вы уже отметили приход', 'Você já registrou a entrada', 'Sie haben sich bereits angemeldet')
add('上课前 1 小时内才能签到', 'Check-in opens 1 hour before the lesson starts', '開始打刻は授業開始の1時間前から可能です', 'Vous pouvez pointer votre arrivée à partir d’une heure avant le cours', 'Puede registrar su entrada a partir de una hora antes de la clase', 'Отметить приход можно не ранее чем за час до начала занятия', 'Você pode registrar a entrada a partir de 1 hora antes da aula', 'Die Anmeldung ist frühestens 1 Stunde vor Unterrichtsbeginn möglich')
add('课程已结束，不能再签到；如需补登请联系教务', 'The lesson has ended. To record a late check-in, contact the academic office', '授業が終了したため、開始打刻はできません。事後登録は教務担当者にご連絡ください', 'Le cours est terminé. Pour faire enregistrer votre arrivée après coup, contactez le service pédagogique', 'La clase ha terminado. Para registrar su entrada fuera de plazo, contacte con la secretaría académica', 'Занятие окончено. Чтобы отметить приход задним числом, обратитесь в учебную часть', 'A aula terminou. Para registrar a entrada fora do prazo, procure a secretaria acadêmica', 'Der Unterricht ist vorbei. Für eine nachträgliche Anmeldung wenden Sie sich bitte an das Schulsekretariat')
add('只能为自己的课签退', 'You can only check out of your own lessons', '自分が担当する授業でのみ終了打刻ができます', 'Vous ne pouvez pointer votre départ que pour vos propres cours', 'Solo puede registrar su salida en las clases que imparte', 'Можно отмечать уход только со своих занятий', 'Você só pode registrar a saída nas aulas que ministra', 'Sie können sich nur von Ihrem eigenen Unterricht abmelden')
add('还没有签到', 'You haven’t checked in yet', 'まだ開始打刻をしていません', 'Vous n’avez pas encore pointé votre arrivée', 'Aún no ha registrado su entrada', 'Вы ещё не отметили приход', 'Você ainda não registrou a entrada', 'Sie haben sich noch nicht angemeldet')
add('已经签退过了', 'You’ve already checked out', 'すでに終了打刻済みです', 'Vous avez déjà pointé votre départ', 'Ya ha registrado su salida', 'Вы уже отметили уход', 'Você já registrou a saída', 'Sie haben sich bereits abgemeldet')
add('已超过签退时间（下课后 6 小时内）；如需补登请联系教务', 'The 6-hour check-out window after class has closed. To record a late check-out, contact the academic office', '終了打刻の期限（授業終了後6時間以内）を過ぎています。事後登録は教務担当者にご連絡ください', 'Le délai de pointage de départ (6 heures après le cours) est dépassé. Pour régulariser votre départ, contactez le service pédagogique', 'Ha vencido el plazo para registrar la salida (6 horas tras la clase). Para registrarla fuera de plazo, contacte con la secretaría académica', 'Срок регистрации ухода (6 часов после занятия) истёк. Чтобы отметить уход задним числом, обратитесь в учебную часть', 'O prazo para registrar a saída (6 horas após a aula) terminou. Para registrá-la fora do prazo, procure a secretaria acadêmica', 'Die Abmeldefrist (6 Stunden nach Unterrichtsende) ist abgelaufen. Für eine nachträgliche Abmeldung wenden Sie sich bitte an das Schulsekretariat')
add('请先填写签到时间', 'Please enter the check-in time first', '先に開始打刻の時刻を入力してください', 'Veuillez d’abord saisir l’heure d’arrivée', 'Indique primero la hora de entrada', 'Сначала укажите время прихода', 'Informe primeiro o horário de entrada', 'Bitte zuerst die Anmeldezeit eingeben')
add('签退时间必须晚于签到时间', 'Check-out must be after check-in', '終了打刻は開始打刻より後の時刻にしてください', 'L’heure de départ doit être postérieure à l’heure d’arrivée', 'La hora de salida debe ser posterior a la de entrada', 'Время ухода должно быть позже времени прихода', 'O horário de saída deve ser posterior ao de entrada', 'Die Abmeldezeit muss nach der Anmeldezeit liegen')
add('签到签退相差不能超过 16 小时', 'Check-in and check-out can’t be more than 16 hours apart', '開始打刻から終了打刻までは16時間以内にしてください', 'Il ne peut pas s’écouler plus de 16 heures entre l’arrivée et le départ', 'No pueden pasar más de 16 horas entre la entrada y la salida', 'Между приходом и уходом должно пройти не более 16 часов', 'O intervalo entre a entrada e a saída não pode ultrapassar 16 horas', 'Zwischen An- und Abmeldung dürfen höchstens 16 Stunden liegen')
add('签到时间与上课时间相差太远，请检查日期', 'Check-in time is too far from the lesson start time. Please check the date', '開始打刻の時刻が授業開始時刻から離れすぎています。日付を確認してください', 'L’heure d’arrivée est trop éloignée du début du cours. Vérifiez la date', 'La hora de entrada difiere demasiado del inicio de la clase. Revise la fecha', 'Время прихода слишком сильно отличается от времени начала занятия. Проверьте дату', 'O horário de entrada está muito distante do início da aula. Confira a data', 'Die Anmeldezeit weicht zu stark vom Unterrichtsbeginn ab. Bitte das Datum prüfen')
add('请填写规则名称', 'Please enter a rule name', 'ルール名を入力してください', 'Veuillez saisir le nom de la règle', 'Indique el nombre de la regla', 'Укажите название правила', 'Informe o nome da regra', 'Bitte einen Regelnamen eingeben')
add('自动生成的工资记录不能修改，如有问题请联系审核人', 'Auto-generated pay records can’t be edited. Contact the reviewer if there’s a problem', '自動生成された給与記録は編集できません。問題がある場合は承認担当者にご連絡ください', 'Les fiches de rémunération générées automatiquement ne peuvent pas être modifiées. En cas de problème, contactez la personne chargée de la validation', 'No se pueden editar los registros de pago generados automáticamente. Si hay algún problema, contacte con el responsable de la revisión', 'Автоматически созданные записи о зарплате нельзя изменять. Если возникли проблемы, обратитесь к проверяющему', 'Não é possível editar registros de pagamento gerados automaticamente. Em caso de problema, entre em contato com o responsável pela revisão', 'Automatisch erstellte Gehaltseinträge können nicht bearbeitet werden. Wenden Sie sich bei Problemen an die prüfende Person')
add('自动生成的工资记录不能删除，如有问题请联系审核人', 'Auto-generated pay records can’t be deleted. Contact the reviewer if there’s a problem', '自動生成された給与記録は削除できません。問題がある場合は承認担当者にご連絡ください', 'Les fiches de rémunération générées automatiquement ne peuvent pas être supprimées. En cas de problème, contactez la personne chargée de la validation', 'No se pueden eliminar los registros de pago generados automáticamente. Si hay algún problema, contacte con el responsable de la revisión', 'Автоматически созданные записи о зарплате нельзя удалять. Если возникли проблемы, обратитесь к проверяющему', 'Não é possível excluir registros de pagamento gerados automaticamente. Em caso de problema, entre em contato com o responsável pela revisão', 'Automatisch erstellte Gehaltseinträge können nicht gelöscht werden. Wenden Sie sich bei Problemen an die prüfende Person')
add('规则编号重复', 'Rule number already in use', 'このルール番号はすでに使用されています', 'Ce numéro de règle est déjà utilisé', 'El número de regla ya está en uso', 'Этот номер правила уже используется', 'Este número de regra já está em uso', 'Diese Regelnummer wird bereits verwendet')
add('请先开启「上课后自动生成工资」', 'Please enable “Automatically generate pay after lessons” first', '先に「授業後に給与を自動生成」を有効にしてください', 'Activez d’abord « Générer automatiquement la rémunération après les cours »', 'Active primero «Generar automáticamente la remuneración después de cada clase»', 'Сначала включите «Автоматически начислять зарплату после занятий»', 'Primeiro, ative “Gerar pagamento automaticamente após as aulas”', 'Bitte zuerst „Vergütung nach dem Unterricht automatisch berechnen“ aktivieren')
add('筛选结果里没有待审核的记录', 'No records in the filtered results are awaiting review', '絞り込み結果に承認待ちの記録はありません', 'Aucun enregistrement en attente de validation dans les résultats filtrés', 'No hay registros pendientes de revisión en los resultados filtrados', 'Среди отфильтрованных записей нет ожидающих проверки', 'Não há registros pendentes de revisão nos resultados filtrados', 'Keine Einträge in den gefilterten Ergebnissen warten auf Prüfung')
add('请填写作业标题', 'Enter a homework title', '課題のタイトルを入力してください', 'Saisissez le titre du devoir', 'Indique el título de la tarea', 'Введите название задания', 'Informe o título da tarefa', 'Geben Sie einen Titel für die Hausaufgabe ein')
add('请选择截止时间', 'Select a due date and time', '締切日時を選択してください', 'Choisissez la date et l’heure limites', 'Seleccione la fecha y hora límite', 'Укажите дату и время сдачи', 'Selecione a data e a hora limite', 'Wählen Sie Abgabedatum und Uhrzeit')
add('作业不存在', 'Homework not found', '課題が見つかりません', 'Devoir introuvable', 'No se encontró la tarea', 'Задание не найдено', 'Tarefa não encontrada', 'Hausaufgabe nicht gefunden')
add('只能管理本人相关的作业', 'You can only manage homework you’re involved in', '自分が関わる課題のみ管理できます', 'Vous ne pouvez gérer que les devoirs qui vous concernent', 'Solo puede gestionar las tareas en las que participa', 'Вы можете управлять только заданиями, к которым имеете отношение', 'Você só pode gerenciar tarefas das quais participa', 'Sie können nur Hausaufgaben verwalten, an denen Sie beteiligt sind')
add('名单里还没有学员，不能发布', 'Add students to the roster before publishing', '名簿に学生がいないため公開できません', 'Ajoutez des élèves à la liste avant de publier', 'Añada estudiantes a la lista antes de publicar', 'Перед публикацией добавьте студентов в список', 'Adicione alunos à lista antes de publicar', 'Fügen Sie vor der Veröffentlichung Schüler zur Liste hinzu')
add('这节课没有学员，不能布置作业', 'You can’t assign homework for a lesson with no students', 'この授業には学生がいないため課題を出せません', 'Impossible de donner un devoir pour une séance sans élèves', 'No puede asignar tareas a una sesión sin estudiantes', 'Нельзя выдать задание для занятия без студентов', 'Não é possível atribuir tarefas a uma aula sem alunos', 'Für eine Unterrichtsstunde ohne Schüler können Sie keine Hausaufgaben aufgeben')
add('只能给本人的课布置作业', 'You can only assign homework for your own lessons', '自分が担当する授業にのみ課題を出せます', 'Vous ne pouvez donner des devoirs que pour vos propres séances', 'Solo puede asignar tareas a sus propias sesiones', 'Можно выдавать задания только для своих занятий', 'Você só pode atribuir tarefas às suas próprias aulas', 'Sie können nur für eigene Unterrichtsstunden Hausaufgaben aufgeben')
add('只能给本人任课的班级布置作业', 'You can only assign homework to classes you teach', '自分が教えるクラスにのみ課題を出せます', 'Vous ne pouvez donner des devoirs qu’aux classes où vous enseignez', 'Solo puede asignar tareas a las clases que imparte', 'Можно выдавать задания только группам, в которых вы преподаёте', 'Você só pode atribuir tarefas às turmas em que leciona', 'Sie können nur Klassen Hausaufgaben aufgeben, die Sie selbst unterrichten')
add('请选择课次或班课', 'Select a lesson or class', '授業またはクラスを選択してください', 'Choisissez une séance ou une classe', 'Seleccione una sesión o una clase', 'Выберите занятие или группу', 'Selecione uma aula ou turma', 'Wählen Sie eine Unterrichtsstunde oder Klasse')
add('当前状态不能这样操作', 'This action isn’t available in the current state', '現在の状態ではこの操作はできません', 'Cette action est impossible dans l’état actuel', 'Esta acción no está disponible en el estado actual', 'Действие недоступно в текущем состоянии', 'Esta ação não está disponível no estado atual', 'Diese Aktion ist im aktuellen Status nicht möglich')
add('已有学员提交，不能删除；可以结束作业', 'This assignment already has submissions. You can close it but can’t delete it.', '提出済みの学生がいるため削除できません。課題を終了することはできます。', 'Des travaux ont déjà été remis. Vous pouvez clôturer le devoir, mais pas le supprimer.', 'Ya hay entregas. Puede cerrar la tarea, pero no eliminarla.', 'Работы уже сданы. Задание можно закрыть, но нельзя удалить.', 'Já há entregas. Você pode encerrar a tarefa, mas não excluí-la.', 'Es liegen bereits Abgaben vor. Sie können die Hausaufgabe beenden, aber nicht löschen.')
add('草稿发布时会自动生成名单', 'The roster is created automatically when you publish the draft', '下書きを公開すると名簿が自動作成されます', 'La liste sera créée automatiquement à la publication du brouillon', 'La lista se creará automáticamente al publicar el borrador', 'Список будет создан автоматически при публикации черновика', 'A lista será criada automaticamente ao publicar o rascunho', 'Die Liste wird beim Veröffentlichen des Entwurfs automatisch erstellt')
add('只能补加班里的学员', 'You can only add students from this class', 'このクラスの学生のみ追加できます', 'Seuls les élèves de cette classe peuvent être ajoutés', 'Solo puede añadir estudiantes de esta clase', 'Можно добавить только студентов этой группы', 'Só é possível adicionar alunos desta turma', 'Sie können nur Schüler dieser Klasse hinzufügen')
add('这名学员不在名单上', 'This student isn’t on the roster', 'この学生は名簿に載っていません', 'Cet élève ne figure pas sur la liste', 'Este estudiante no figura en la lista', 'Этого студента нет в списке', 'Este aluno não está na lista', 'Dieser Schüler steht nicht auf der Liste')
add('提交记录不存在', 'Submission not found', '提出記録が見つかりません', 'Travail remis introuvable', 'No se encontró la entrega', 'Сданная работа не найдена', 'Entrega não encontrada', 'Abgabe nicht gefunden')
add('学员已经重新提交，请批改最新的一次', 'The student has resubmitted. Grade the latest submission.', '学生が再提出しました。最新の提出内容を添削してください。', 'L’élève a rendu une nouvelle version. Corrigez la plus récente.', 'El estudiante ha vuelto a entregar la tarea. Corrija la última versión.', 'Студент сдал работу заново. Проверьте последнюю версию.', 'O aluno fez uma nova entrega. Corrija a versão mais recente.', 'Der Schüler hat die Arbeit erneut abgegeben. Korrigieren Sie die neueste Version.')
add('请填写分数', 'Enter a score', '点数を入力してください', 'Saisissez une note', 'Indique la puntuación', 'Укажите балл', 'Informe a nota', 'Geben Sie die Punktzahl ein')
add('退回时请写明需要修改的地方', 'Explain what to change before returning the work', '差し戻す場合は修正点を記入してください', 'Précisez les corrections à apporter avant de renvoyer le devoir', 'Indique qué debe corregir el estudiante antes de devolver la tarea', 'При возврате укажите, что нужно исправить', 'Ao devolver a tarefa, indique o que precisa ser corrigido', 'Geben Sie bei der Rückgabe an, was zu ändern ist')
add('作业未发布或已结束', 'This assignment hasn’t been published or is already closed', 'この課題は未公開または終了済みです', 'Ce devoir n’est pas encore publié ou est déjà clôturé', 'La tarea aún no se ha publicado o ya está cerrada', 'Задание ещё не опубликовано или уже закрыто', 'A tarefa ainda não foi publicada ou já foi encerrada', 'Diese Hausaufgabe ist noch nicht veröffentlicht oder bereits beendet')
add('1 小时内已经催交过了，请稍后再试', 'A reminder was sent within the last hour. Try again later.', '過去1時間以内に提出を催促しています。しばらくしてからもう一度お試しください。', 'Un rappel a été envoyé il y a moins d’une heure. Réessayez plus tard.', 'Ya se envió un recordatorio hace menos de una hora. Inténtelo más tarde.', 'Напоминание уже отправлялось менее часа назад. Повторите попытку позже.', 'Já foi enviado um lembrete há menos de uma hora. Tente novamente mais tarde.', 'Vor weniger als einer Stunde wurde bereits eine Erinnerung gesendet. Versuchen Sie es später erneut.')
add('所有学员都已提交', 'All students have submitted their work', '全員が提出済みです', 'Tous les élèves ont rendu leur devoir', 'Todos los estudiantes han entregado la tarea', 'Все студенты сдали работу', 'Todos os alunos já entregaram a tarefa', 'Alle Schüler haben ihre Arbeit abgegeben')
add('请填写作业内容', 'Enter your homework answer', '課題の内容を入力してください', 'Saisissez votre réponse', 'Escriba su respuesta', 'Введите ответ на задание', 'Digite sua resposta', 'Geben Sie Ihre Antwort ein')
add('请上传作业文件', 'Upload your homework file', '課題のファイルをアップロードしてください', 'Ajoutez le fichier de votre devoir', 'Suba el archivo de la tarea', 'Загрузите файл с работой', 'Envie o arquivo da tarefa', 'Laden Sie Ihre Hausaufgabe als Datei hoch')
add('请填写内容或上传文件', 'Enter text or upload a file', '内容を入力するか、ファイルをアップロードしてください', 'Saisissez du texte ou ajoutez un fichier', 'Escriba un texto o suba un archivo', 'Введите текст или загрузите файл', 'Digite um texto ou envie um arquivo', 'Geben Sie Text ein oder laden Sie eine Datei hoch')
add('刚刚已经提交过了', 'You just submitted this assignment', 'この課題は先ほど提出済みです', 'Vous venez de rendre ce devoir', 'Acaba de entregar esta tarea', 'Вы только что сдали эту работу', 'Você acabou de entregar esta tarefa', 'Sie haben diese Hausaufgabe gerade schon abgegeben')
add('最多 20 个文件', 'Up to 20 files', 'ファイルは最大20件まで', '20 fichiers maximum', 'Máximo 20 archivos', 'Не более 20 файлов', 'No máximo 20 arquivos', 'Maximal 20 Dateien')
add('请选择要复制的单元', 'Select units to copy', 'コピーする単元を選択してください', 'Sélectionnez les unités à copier', 'Seleccione las unidades que desea copiar', 'Выберите разделы для копирования', 'Selecione as unidades a copiar', 'Wählen Sie die zu kopierenden Einheiten aus')
add('请填写单元标题', 'Enter a unit title', '単元名を入力してください', 'Saisissez le titre de l’unité', 'Introduzca el título de la unidad', 'Введите название раздела', 'Informe o título da unidade', 'Geben Sie einen Titel für die Einheit ein')
add('单元不存在', 'Unit not found', '単元が見つかりません', 'Unité introuvable', 'Unidad no encontrada', 'Раздел не найден', 'Unidade não encontrada', 'Einheit nicht gefunden')
add('内容不存在', 'Content not found', 'コンテンツが見つかりません', 'Contenu introuvable', 'Contenido no encontrado', 'Материал не найден', 'Conteúdo não encontrado', 'Inhalt nicht gefunden')
add('课次不属于这个班课', 'This lesson does not belong to this class', 'この授業はこのクラスのものではありません', 'Cette séance ne fait pas partie de cette classe', 'Esta sesión no pertenece a esta clase', 'Занятие не относится к этой группе', 'Esta aula não pertence a esta turma', 'Diese Stunde gehört nicht zu dieser Klasse')
add('这节课已经有单元了', 'This lesson already has a unit', 'この授業にはすでに単元があります', 'Cette séance a déjà une unité', 'Esta sesión ya tiene una unidad', 'У этого занятия уже есть раздел', 'Esta aula já tem uma unidade', 'Für diese Stunde gibt es bereits eine Einheit')
add('文件不存在，请重新上传', 'File not found. Upload it again', 'ファイルが見つかりません。再度アップロードしてください', 'Fichier introuvable. Ajoutez-le à nouveau', 'Archivo no encontrado. Vuelva a subirlo', 'Файл не найден. Загрузите его заново', 'Arquivo não encontrado. Envie-o novamente', 'Datei nicht gefunden. Laden Sie sie erneut hoch')
add('请填写以 http:// 或 https:// 开头的链接', 'Enter a URL starting with http:// or https://', 'http:// または https:// で始まるURLを入力してください', 'Saisissez un lien commençant par http:// ou https://', 'Introduzca un enlace que empiece por http:// o https://', 'Введите ссылку, начинающуюся с http:// или https://', 'Informe um link que comece com http:// ou https://', 'Geben Sie einen Link ein, der mit http:// oder https:// beginnt')
add('需要「题库与测验：录题、组卷、发布、指派」权限', 'Required permission: “Question bank & quizzes: write questions, build, publish and assign quizzes”', '「問題バンクとテスト：問題作成・テスト作成・公開・配信」の権限が必要です', 'Autorisation requise : « Banque de questions et quiz : saisir, composer, publier, attribuer »', 'Se requiere el permiso «Banco de preguntas y cuestionarios: crear, montar, publicar y asignar»', 'Необходимо право «Банк вопросов и тесты: создание, сборка, публикация, назначение»', 'Permissão necessária: “Banco de questões e testes: criar, montar, publicar e atribuir”', 'Erforderliche Berechtigung: „Fragenpool & Tests: Fragen erfassen, Tests erstellen, veröffentlichen, zuweisen“')
add('请选择测验', 'Select a quiz', '小テストを選択してください', 'Choisissez un quiz', 'Seleccione un cuestionario', 'Выберите тест', 'Selecione um teste', 'Wählen Sie einen Test aus')
add('测验不存在，或不在您的数据范围内', 'Quiz not found or outside your data scope', '小テストが見つからないか、アクセス範囲外です', 'Quiz introuvable ou hors de votre périmètre', 'El cuestionario no existe o está fuera de su ámbito de acceso', 'Тест не найден или недоступен вам', 'O teste não existe ou está fora do seu escopo de acesso', 'Test nicht gefunden oder außerhalb Ihres Zugriffsbereichs')
add('这个单元里已经有这份测验了', 'This unit already includes this quiz', 'この小テストはすでに単元に追加されています', 'Ce quiz figure déjà dans cette unité', 'Esta unidad ya incluye este cuestionario', 'Этот тест уже есть в разделе', 'Esta unidade já inclui este teste', 'Dieser Test ist bereits in der Einheit enthalten')
add('请选择作业', 'Select a homework assignment', '課題を選択してください', 'Choisissez un devoir', 'Seleccione una tarea', 'Выберите задание', 'Selecione uma tarefa', 'Wählen Sie eine Hausaufgabe aus')
add('只能添加本班的作业', 'Only homework for this class can be added', 'このクラスの課題のみ追加できます', 'Seuls les devoirs de cette classe peuvent être ajoutés', 'Solo puede añadir tareas de esta clase', 'Можно добавлять только задания этой группы', 'Só é possível adicionar tarefas desta turma', 'Sie können nur Hausaufgaben dieser Klasse hinzufügen')
add('这个单元里已经有这份作业了', 'This unit already includes this homework assignment', 'この課題はすでに単元に追加されています', 'Ce devoir figure déjà dans cette unité', 'Esta unidad ya incluye esta tarea', 'Это задание уже есть в разделе', 'Esta unidade já inclui esta tarefa', 'Diese Hausaufgabe ist bereits in der Einheit enthalten')
add('时间格式不对', 'Invalid time format', '時刻の形式が正しくありません', 'Format d’heure incorrect', 'Formato de hora incorrecto', 'Неверный формат времени', 'Formato de hora inválido', 'Ungültiges Zeitformat')
add('请选择单元', 'Select a unit', '単元を選択してください', 'Choisissez une unité', 'Seleccione una unidad', 'Выберите раздел', 'Selecione uma unidade', 'Wählen Sie eine Einheit aus')
add('只有资料记录阅览', 'Views are recorded only for materials', '閲覧を記録するのは資料のみです', 'Seules les consultations de supports sont enregistrées', 'Solo se registran las consultas de materiales', 'Просмотры фиксируются только для учебных материалов', 'Só são registradas visualizações de materiais', 'Aufrufe werden nur für Unterrichtsmaterialien erfasst')
add('单元还没公开，学员看不到', 'Students cannot see this unit until it is published', '単元がまだ公開されていないため、学生には表示されません', 'Les élèves ne voient pas encore cette unité car elle n’est pas publiée', 'Los estudiantes aún no pueden ver la unidad porque no se ha publicado', 'Раздел ещё не опубликован и не виден студентам', 'Os alunos não veem a unidade porque ela ainda não foi publicada', 'Die Einheit ist noch nicht veröffentlicht und für Schüler nicht sichtbar')
add('学生端「我的课程」已关闭', '“My courses” is disabled in the student portal', '学生画面の「マイコース」は無効になっています', '« Mes cours » est désactivé dans l’espace élève', '«Mis cursos» está desactivado en el portal del estudiante', 'Страница «Мои курсы» отключена в кабинете студента', '“Meus cursos” está desativado no portal do aluno', '„Meine Kurse“ ist im Schülerportal deaktiviert')
add('请选择另一个班课', 'Select another class', '別のクラスを選択してください', 'Choisissez une autre classe', 'Seleccione otra clase', 'Выберите другую группу', 'Selecione outra turma', 'Wählen Sie eine andere Klasse aus')
add('这份作业不打分，不能转入成绩', 'This homework is not scored and cannot be transferred to Grades', 'この課題は点数を付けないため、成績管理に反映できません', 'Ce devoir n’est pas noté et ne peut pas être transféré vers Notes', 'Esta tarea no se puntúa y no puede transferirse a Calificaciones', 'За это задание не начисляются баллы, поэтому его нельзя перенести в «Оценки»', 'Esta tarefa não vale pontos e não pode ser transferida para Notas', 'Für diese Hausaufgabe gibt es keine Punkte. Sie kann nicht in die Noten übertragen werden')
add('还没有已批改并打分的提交', 'No submissions have been graded and scored yet', '添削・採点済みの提出物はまだありません', 'Aucun devoir rendu n’a encore été corrigé et noté', 'Aún no hay entregas corregidas y puntuadas', 'Пока нет проверенных работ с выставленными баллами', 'Ainda não há entregas corrigidas e pontuadas', 'Noch keine korrigierten Abgaben mit Punktzahl')
add('请选择要并入的考试', 'Select an assessment to add scores to', '追加先の試験を選択してください', 'Choisissez l’évaluation à compléter', 'Seleccione la evaluación a la que se añadirán las notas', 'Выберите контрольную для добавления баллов', 'Selecione a avaliação que receberá as notas', 'Wählen Sie die Prüfung aus, der die Punkte hinzugefügt werden sollen')
add('只能并入同一校区的考试', 'You can only add scores to an assessment on the same campus', '同じ校舎の試験にのみ追加できます', 'Vous ne pouvez ajouter des notes qu’à une évaluation du même campus', 'Solo puede añadir notas a una evaluación del mismo campus', 'Баллы можно добавить только в контрольную того же филиала', 'Só é possível adicionar notas a uma avaliação do mesmo campus', 'Sie können Punkte nur in eine Prüfung desselben Standorts übernehmen')

add('IP 格式不对，请填写如 203.0.113.10 或 203.0.113.0/24', 'Invalid IP format. Enter an address such as 203.0.113.10 or 203.0.113.0/24', 'IPアドレスの形式が正しくありません。203.0.113.10 または 203.0.113.0/24 のように入力してください', 'Format IP incorrect. Exemple : 203.0.113.10 ou 203.0.113.0/24', 'Formato de IP incorrecto. Ejemplo: 203.0.113.10 o 203.0.113.0/24', 'Неверный формат IP. Пример: 203.0.113.10 или 203.0.113.0/24', 'Formato de IP inválido. Exemplo: 203.0.113.10 ou 203.0.113.0/24', 'Ungültiges IP-Format. Beispiel: 203.0.113.10 oder 203.0.113.0/24')
add('口令错误次数太多，请稍后再试，或请老师手动点名', 'Too many incorrect codes. Try again later or ask your teacher to record attendance manually', 'コードの入力ミスが多すぎます。しばらくしてから再試行するか、先生に出欠の手動入力を依頼してください', 'Trop de codes incorrects. Réessayez plus tard ou demandez à l’enseignant de noter votre présence manuellement', 'Demasiados códigos incorrectos. Inténtelo más tarde o pida al docente que registre su asistencia manualmente', 'Слишком много неверных попыток. Повторите позже или попросите преподавателя отметить вас вручную', 'Muitas tentativas com código incorreto. Tente mais tarde ou peça ao professor que registre sua presença manualmente', 'Zu viele falsche Codes. Versuchen Sie es später erneut oder bitten Sie die Lehrkraft, Ihre Anwesenheit manuell zu erfassen')
add('只支持 30 或 90 天', 'Only 30 or 90 days are supported', '指定できるのは30日または90日のみです', 'Seules les durées de 30 ou 90 jours sont acceptées', 'Solo se admiten períodos de 30 o 90 días', 'Можно выбрать только 30 или 90 дней', 'Só é possível selecionar 30 ou 90 dias', 'Nur 30 oder 90 Tage sind möglich')
add('无权查看该学员的学习概况', 'You do not have permission to view this student’s learning overview', 'この学生の学習状況を閲覧する権限がありません', 'Vous n’avez pas accès au bilan de cet élève', 'No tiene permiso para ver el resumen académico de este estudiante', 'У вас нет доступа к сводке об учёбе этого студента', 'Você não tem permissão para ver o resumo acadêmico deste aluno', 'Sie dürfen die Lernübersicht dieses Schülers nicht einsehen')
add('预警不存在或已解除', 'Alert not found or already cleared', 'アラートが見つからないか、すでに解除されています', 'Alerte introuvable ou déjà levée', 'La alerta no existe o ya se cerró', 'Оповещение не найдено или уже снято', 'Alerta não encontrado ou já encerrado', 'Warnung nicht gefunden oder bereits aufgehoben')
add('未开启学生自助签到（业务规则）', 'Student self check-in is disabled in Business rules', '「業務ルール」で学生のセルフチェックインが無効になっています', 'L’enregistrement par les élèves est désactivé dans « Règles métier »', 'El registro por el estudiante está desactivado en «Reglas de negocio»', 'Самостоятельная отметка отключена в разделе «Бизнес-правила»', 'O registro pelo próprio aluno está desativado em “Regras de negócio”', 'Der selbstständige Check-in ist unter „Geschäftsregeln“ deaktiviert')
add('需要点名权限', 'Permission to take attendance is required', '出欠確認の権限が必要です', 'Vous devez avoir le droit de faire l’appel', 'Se necesita permiso para pasar lista', 'Необходимо право отмечать посещаемость', 'É preciso ter permissão para fazer a chamada', 'Sie benötigen die Berechtigung zur Anwesenheitserfassung')
add('只能在上课前 30 分钟到下课后 15 分钟之间开启签到', 'Check-in can only start from 30 minutes before class to 15 minutes after it ends', 'チェックインを開始できるのは授業開始30分前から終了15分後までです', 'L’enregistrement ne peut être ouvert que de 30 min avant le début à 15 min après la fin du cours', 'Solo se puede abrir el registro desde 30 minutos antes del inicio hasta 15 minutos después del fin de la clase', 'Открыть отметку можно не раньше чем за 30 минут до начала занятия и не позже чем через 15 минут после его окончания', 'Só é possível abrir o registro de 30 minutos antes do início até 15 minutos após o fim da aula', 'Der Check-in kann nur ab 30 Minuten vor Unterrichtsbeginn bis 15 Minuten nach Unterrichtsende gestartet werden')
add('签到还没有开启', 'Check-in has not opened yet', 'チェックインの受付はまだ始まっていません', 'L’enregistrement n’est pas encore ouvert', 'El registro aún no está abierto', 'Отметка ещё не открыта', 'O registro ainda não foi aberto', 'Der Check-in ist noch nicht geöffnet')
add('已经超过下课后 15 分钟，不能再延长', 'Class ended more than 15 minutes ago. Check-in can no longer be extended', '授業終了から15分を過ぎたため、チェックインを延長できません', 'Le cours est terminé depuis plus de 15 minutes. Impossible de prolonger l’enregistrement', 'La clase terminó hace más de 15 minutos. Ya no se puede ampliar el registro', 'Занятие закончилось более 15 минут назад. Продлить отметку нельзя', 'A aula terminou há mais de 15 minutos. Não é mais possível prorrogar o registro', 'Der Unterricht endete vor mehr als 15 Minuten. Der Check-in kann nicht mehr verlängert werden')
add('学生自助签到未开启', 'Student self check-in is disabled', '学生のセルフチェックインが無効になっています', 'L’enregistrement par les élèves est désactivé', 'El registro por el estudiante está desactivado', 'Самостоятельная отметка студентов отключена', 'O registro pelo próprio aluno está desativado', 'Der selbstständige Check-in für Schüler ist deaktiviert')
add('请输入 4 位数字口令', 'Enter the 4-digit code', '4桁の数字コードを入力してください', 'Saisissez le code à 4 chiffres', 'Introduzca el código de 4 dígitos', 'Введите четырёхзначный код', 'Digite o código de 4 dígitos', 'Geben Sie den vierstelligen Code ein')
add('请连接学校的网络（Wi-Fi）后再签到，或请老师手动点名', 'Connect to the school Wi-Fi before checking in or ask your teacher to record attendance manually', '学校のWi-Fiに接続してからチェックインするか、先生に出欠の手動入力を依頼してください', 'Connectez-vous au Wi-Fi de l’école avant d’enregistrer votre présence ou demandez à l’enseignant de la noter manuellement', 'Conéctese a la red Wi-Fi del centro antes de registrar su asistencia o pida al docente que la registre manualmente', 'Подключитесь к школьной сети Wi-Fi, чтобы отметиться, или попросите преподавателя отметить вас вручную', 'Conecte-se ao Wi-Fi da escola antes de registrar presença ou peça ao professor que a registre manualmente', 'Verbinden Sie sich vor dem Check-in mit dem Schul-WLAN oder bitten Sie die Lehrkraft, Ihre Anwesenheit manuell zu erfassen')
add('这节课现在没有开放签到，请看老师的屏幕或请老师手动点名', 'Check-in is closed for this lesson. Check your teacher’s screen or ask them to record attendance manually', 'この授業は現在チェックインを受け付けていません。先生の画面を確認するか、先生に出欠の手動入力を依頼してください', 'L’enregistrement est fermé pour ce cours. Consultez l’écran de l’enseignant ou demandez-lui de noter votre présence manuellement', 'El registro está cerrado para esta clase. Consulte la pantalla del docente o pídale que registre su asistencia manualmente', 'Сейчас на этом занятии отметиться нельзя. Посмотрите на экран преподавателя или попросите его отметить вас вручную', 'O registro está fechado para esta aula. Confira a tela do professor ou peça a ele que registre sua presença manualmente', 'Der Check-in für diese Stunde ist geschlossen. Sehen Sie auf den Bildschirm der Lehrkraft oder bitten Sie sie, Ihre Anwesenheit manuell zu erfassen')
add('现在没有可以签到的课', 'No lessons are open for check-in right now', '現在チェックインできる授業はありません', 'Aucun cours n’est ouvert à l’enregistrement pour le moment', 'No hay clases con registro abierto en este momento', 'Сейчас нет занятий, на которых можно отметиться', 'Não há aulas com registro aberto agora', 'Derzeit ist für keine Stunde der Check-in geöffnet')
add('口令不对或已过期，请输入屏幕上最新的口令', 'Incorrect or expired code. Enter the latest code on the screen', 'コードが違うか、有効期限が切れています。画面に表示されている最新のコードを入力してください', 'Code incorrect ou expiré. Saisissez le dernier code affiché à l’écran', 'Código incorrecto o caducado. Introduzca el último código de la pantalla', 'Код неверен или устарел. Введите новый код с экрана', 'Código incorreto ou expirado. Digite o código mais recente da tela', 'Code falsch oder abgelaufen. Geben Sie den aktuellen Code vom Bildschirm ein')
add('签到失败，请重试', 'Check-in failed. Try again', 'チェックインに失敗しました。もう一度お試しください', 'Échec de l’enregistrement. Réessayez', 'No se pudo registrar la asistencia. Inténtelo de nuevo', 'Не удалось отметиться. Повторите попытку', 'Não foi possível registrar a presença. Tente novamente', 'Check-in fehlgeschlagen. Versuchen Sie es erneut')

add("在留指导", "Residence guidance", "在留指導", "Suivi du statut de séjour", "Orientación sobre el estatus de residencia", "Консультации по пребыванию", "Orientação sobre o status de residência", "Aufenthaltsberatung")
add("保护者简报", "Guardian briefing", "保護者向けレポート", "Bulletin aux responsables", "Boletín para tutores", "Сводка для опекунов", "Boletim para responsáveis", "Elternbericht")
add("出席率预警", "Low attendance alert", "出席率低下のお知らせ", "Alerte d’assiduité", "Alerta de baja asistencia", "Низкая посещаемость", "Alerta de baixa frequência", "Warnung bei geringer Anwesenheit")
add("在留期限提醒", "Residence expiry reminder", "在留期限のお知らせ", "Rappel de fin de séjour", "Aviso de vencimiento del permiso de residencia", "Напоминание о сроке пребывания", "Aviso de vencimento da autorização de residência", "Erinnerung an die Aufenthaltsfrist")
add("月度出席率", "Monthly attendance", "月間出席率", "Assiduité mensuelle", "Asistencia mensual", "Посещаемость за месяц", "Frequência mensal", "Monatliche Anwesenheit")
add("每名学员最多添加三位保护者", "Up to three guardians per student", "学生1名につき保護者は3名までです", "Trois responsables maximum par élève", "Máximo tres tutores por estudiante", "До трёх опекунов на студента", "Até três responsáveis por aluno", "Bis zu drei Erziehungsberechtigte pro Person")
add("请先配置邮件中的系统访问地址", "Save the System URL in Email (SMTP) settings first", "先に「メール（SMTP）設定」で「システムのアクセス URL」を保存してください", "Enregistrez d’abord l’adresse du système dans « Paramètres e-mail (SMTP) »", "Guarda primero la URL del sistema en «Configuración de correo (SMTP)»", "Сначала сохраните адрес системы в разделе «Настройки почты (SMTP)»", "Primeiro, salve o endereço do sistema em “Configurações de e-mail (SMTP)”", "Speichern Sie zuerst die Systemadresse unter „E-Mail-Einstellungen (SMTP)“")
add("邮件发送失败", "Email delivery failed", "メール送信に失敗しました", "Échec de l’envoi", "No se pudo enviar el correo", "Не удалось отправить письмо", "Falha no envio de e-mail", "E-Mail-Versand fehlgeschlagen")
add("已发布报告数", "Published reports", "公開済みレポート数", "Rapports publiés", "Informes publicados", "Опубликовано отчётов", "Relatórios publicados", "Veröffentlichte Berichte")
add("护照期限提醒", "Passport expiry reminder", "旅券期限のお知らせ", "Rappel d’expiration du passeport", "Aviso de vencimiento del pasaporte", "Напоминание о сроке паспорта", "Aviso de validade do passaporte", "Erinnerung an den Passablauf")
add('请勿填写完整在留卡号', 'Do not enter the full residence card number', '在留カード番号を全桁入力しないでください', 'Ne saisissez pas le numéro complet de la carte de séjour', 'No introduzca el número completo de la tarjeta de residencia', 'Не вводите полный номер карты резидента', 'Não informe o número completo do cartão de residência', 'Bitte nicht die vollständige Nummer der Aufenthaltskarte eingeben')
add('客户已有出愿记录，不能删除','Customers with applications cannot be deleted','出願記録がある顧客は削除できません','Impossible de supprimer un client ayant une candidature','No se puede eliminar un cliente con solicitudes','Нельзя удалить клиента с заявками','Não é possível excluir clientes com candidaturas','Kunden mit Bewerbungen können nicht gelöscht werden')
add('请检查入学流程的必填日期和先后顺序','Check required dates and their order','必須日付と前後関係をご確認ください','Vérifiez les dates obligatoires et leur ordre','Revise las fechas obligatorias y su orden','Проверьте обязательные даты и их порядок','Verifique as datas obrigatórias e a ordem','Pflichtdaten und Reihenfolge prüfen')
add('材料模板国籍重复或缺少默认模板','Duplicate nationality or missing default template','国籍が重複しているか既定のテンプレートがありません','Nationalité en double ou modèle par défaut absent','Nacionalidad duplicada o falta la plantilla predeterminada','Повтор гражданства или нет шаблона по умолчанию','Nacionalidade duplicada ou modelo padrão ausente','Doppelte Nationalität oder fehlende Standardvorlage')
add('该入学期已有出愿记录，不能删除','This intake has application records and cannot be deleted','この入学期には出願記録があるため削除できません','Cette rentrée comporte des candidatures et ne peut pas être supprimée','Este ingreso tiene solicitudes y no se puede eliminar','В этом наборе есть заявления, удалить нельзя','Este ingresso tem candidaturas e não pode ser excluído','Für diesen Eintrittstermin gibt es Bewerbungen; Löschen nicht möglich')
add('不允许此状态变更','Invalid status transition','この状態には変更できません','Changement de statut interdit','Cambio de estado no permitido','Недопустимая смена статуса','Mudança de status não permitida','Statuswechsel nicht zulässig')
add('请先删除材料文件','Delete the files first','先に添付ファイルを削除してください','Supprimez d’abord les fichiers','Elimine los archivos primero','Сначала удалите файлы','Exclua os arquivos primeiro','Zuerst Dateien löschen')
add('请填写原因','Enter a reason','理由を入力してください','Indiquez un motif','Indique el motivo','Укажите причину','Informe o motivo','Grund eingeben')
add('请先在入学流程中处理该客户','Handle this customer in student intake first','先に「出願管理」でこの顧客の手続きを行ってください','Traitez ce client dans les admissions au préalable','Gestione primero al cliente en ingresos','Сначала обработайте клиента в разделе приёма','Trate o cliente no processo de ingresso primeiro','Kunden zuerst im Aufnahmeverfahren bearbeiten')
add('记录已变更，请刷新后重试','Record changed. Refresh and try again','記録が変更されました。再読み込みしてください','Dossier modifié. Actualisez puis réessayez','Registro modificado. Actualice y vuelva a intentar','Запись изменена. Обновите страницу','Registro alterado. Atualize e tente novamente','Datensatz geändert. Aktualisieren und erneut versuchen')
add('提交入学材料','Submit admission documents','入学書類の提出','Déposer les pièces d’admission','Enviar documentos de ingreso','Подать документы для поступления','Enviar documentos de ingresso','Aufnahmeunterlagen einreichen')
add('请删除到期入学材料','Delete expired admission files','保存期限切れの入学書類を削除してください','Supprimer les pièces expirées','Elimine los archivos vencidos','Удалите устаревшие документы','Exclua os documentos vencidos','Abgelaufene Aufnahmeunterlagen löschen')
add('入学材料即将截止','Admission documents due soon','入学書類の締切間近です','Échéance des pièces proche','Se acerca el plazo de entrega','Истекает срок подачи документов','Prazo dos documentos próximo','Dokumentenfrist läuft bald ab')
add('请确认学费','Confirm tuition payment','学費の入金をご確認ください','Confirmez le paiement des frais','Confirme el pago de matrícula','Подтвердите оплату обучения','Confirme o pagamento do curso','Zahlung des Schulgelds bestätigen')
add('COE 即将到期','COE expires soon','COEの有効期限が近づいています','Le COE expire bientôt','El COE vence pronto','Срок действия COE истекает','O COE vence em breve','COE läuft bald ab')
add('接机提醒','Airport pickup reminder','空港出迎えのお知らせ','Rappel d’accueil à l’aéroport','Aviso de recogida en aeropuerto','Встреча в аэропорту','Lembrete de recepção no aeroporto','Erinnerung an Flughafenabholung')
add('请填写特批理由','Enter the reason for the exception.','特例承認の理由を入力してください。','Indiquez le motif de la dérogation.','Indique el motivo de la excepción.','Укажите причину исключения.','Informe o motivo da exceção.','Bitte begründen Sie die Ausnahme.')
add('请确认在籍或休学年限超限','Acknowledge the enrollment or leave limit overrun.','在籍・休学年限の超過を確認してください。','Confirmez le dépassement de la durée autorisée.','Confirme que se ha superado el plazo permitido.','Подтвердите превышение допустимого срока.','Confirme que o prazo foi excedido.','Bestätigen Sie die Überschreitung der Studien- oder Beurlaubungsdauer.')
add('请先设置学科代码','Set the program code first.','先に学科コードを設定してください。','Définissez le code de filière.','Configure el código del programa.','Сначала задайте код программы.','Defina o código do curso.','Bitte zuerst den Studiengangscode festlegen.')
add('请通过学籍异动办理','Use enrollment changes.','学籍異動から手続きしてください。','Utilisez les changements de statut.','Use los cambios de matrícula.','Используйте раздел изменения статуса.','Use as alterações de matrícula.','Bitte die Statusänderung verwenden.')
add('入管届出','Immigration notice','入管への届出','Déclaration à l’immigration','Aviso a inmigración','Уведомление миграционной службы','Aviso à imigração','Meldung an die Ausländerbehörde')
add('复学后请重新选课','Register again after returning.','復学後は履修を再登録してください。','Réinscrivez-vous à la reprise.','Vuelva a matricularse al regresar.','После возвращения запишитесь заново.','Faça nova matrícula ao retornar.','Nach Rückkehr erneut anmelden.')
add('已分配毕业编号，不能修改学科代码','The program code cannot be changed after a diploma number has been assigned.','卒業証書番号の発番後は学科コードを変更できません。','Le code de filière ne peut plus être modifié après attribution d’un numéro de diplôme.','No se puede cambiar el código del programa tras asignar un número de diploma.','После присвоения номера диплома код программы изменить нельзя.','Não é possível alterar o código do curso após a atribuição de um número de diploma.','Nach Vergabe einer Abschlussnummer kann der Studiengangscode nicht mehr geändert werden.')
add('证明书核验密钥不可用','The certificate verification key is unavailable.','証明書の検証用キーを使用できません。','La clé de vérification des attestations est indisponible.','La clave de verificación del certificado no está disponible.','Ключ проверки справки недоступен.','A chave de verificação do certificado está indisponível.','Der Prüfschlüssel für Bescheinigungen ist nicht verfügbar.')

// 订单、报价与入学申请
add("清单已包含模板中的全部材料", "The checklist already contains all documents in the template", "テンプレートの提出書類はすべて一覧に含まれています", "La liste contient déjà toutes les pièces du modèle", "La lista ya contiene todos los documentos de la plantilla", "Все документы из шаблона уже есть в списке", "A lista já contém todos os documentos do modelo", "Alle Unterlagen aus der Vorlage stehen bereits auf der Liste")
add("请只填写当前步骤的资料", "Only enter information for the current step", "現在のステップの項目のみ入力してください", "Renseignez uniquement les informations de l’étape en cours", "Complete solo los datos del paso actual", "Заполните только поля текущего этапа", "Preencha apenas os dados da etapa atual", "Füllen Sie nur die Felder des aktuellen Schritts aus")
add("仅可在提交入管前更换入学期", "You can only change the intake term before filing with immigration", "入学期を変更できるのは入管への申請前のみです", "La rentrée ne peut être modifiée qu’avant le dépôt à l’immigration", "Solo puede cambiar el periodo de ingreso antes de presentar la solicitud ante Inmigración", "Сменить период набора можно только до подачи документов в миграционную службу", "Só é possível alterar o período de ingresso antes do envio à imigração", "Der Aufnahmetermin lässt sich nur vor der Antragstellung bei der Einwanderungsbehörde ändern")
add("首付款金额不得超过应收", "The down payment cannot exceed the amount due", "初回入金額は請求額以下にしてください", "Le premier versement ne peut pas dépasser le montant dû", "El pago inicial no puede superar el importe adeudado", "Первый взнос не может превышать сумму к оплате", "A entrada não pode exceder o valor devido", "Die Anzahlung darf den Rechnungsbetrag nicht überschreiten")
add("报价与学员不匹配", "The quote is for a different student", "見積の対象学生が一致しません", "Le devis concerne un autre élève", "El presupuesto corresponde a otro estudiante", "Смета составлена для другого студента", "O orçamento é de outro aluno", "Das Angebot gehört zu einem anderen Schüler")
add("报价已失效或已转订单", "The quote is no longer valid or has already been converted to an order", "この見積は無効か、すでに受注済みです", "Le devis n’est plus valide ou a déjà été converti en commande", "El presupuesto ya no es válido o ya se convirtió en pedido", "Смета недействительна или уже преобразована в заказ", "O orçamento perdeu a validade ou já foi convertido em pedido", "Das Angebot ist ungültig oder wurde bereits in einen Auftrag umgewandelt")
add("全额退费后不可修改明细", "Order items cannot be edited after a full refund", "全額返金後は注文明細を変更できません", "Les lignes de commande ne sont plus modifiables après un remboursement intégral", "No se pueden modificar los conceptos tras un reembolso total", "После полного возврата нельзя изменить позиции заказа", "Não é possível alterar os itens após o reembolso integral", "Nach vollständiger Erstattung lassen sich die Auftragspositionen nicht mehr ändern")
add("应收不能低于实收金额，请先退费", "The amount due cannot be less than the amount received. Issue a refund first", "請求額を入金済みの金額より少なくするには、先に返金してください", "Le montant dû ne peut pas être inférieur au montant encaissé. Effectuez d’abord un remboursement", "El importe adeudado no puede ser inferior al cobrado. Realice primero un reembolso", "Сумма к оплате не может быть меньше полученной. Сначала оформите возврат", "O valor devido não pode ser menor que o recebido. Faça o reembolso primeiro", "Der Rechnungsbetrag darf nicht unter dem Zahlungseingang liegen. Erstatten Sie zuerst die Differenz")
add("应收已变化，请同时调整分期", "The amount due has changed. Update the installments as well", "請求額が変わったため、分割払いの内容もあわせて変更してください", "Le montant dû a changé. Ajustez aussi l’échéancier", "El importe adeudado ha cambiado. Ajuste también las cuotas", "Сумма к оплате изменилась. Обновите и график рассрочки", "O valor devido mudou. Ajuste também as parcelas", "Der Rechnungsbetrag hat sich geändert. Passen Sie auch die Raten an")
add("缴费金额超过待收金额，请确认", "The payment exceeds the outstanding balance. Please confirm", "入金額が未収額を超えています。ご確認ください", "Le paiement dépasse le solde dû. Veuillez confirmer", "El pago supera el saldo pendiente. Confirme el importe", "Платёж превышает остаток к оплате. Подтвердите сумму", "O pagamento excede o saldo devedor. Confirme o valor", "Die Zahlung übersteigt den offenen Betrag. Bitte bestätigen Sie die Zahlung")
add("累计收款超出范围", "Total payments received exceed the allowed limit", "入金累計額が上限を超えています", "Le total des encaissements dépasse la limite autorisée", "El total cobrado supera el límite permitido", "Общая сумма поступлений превышает допустимый предел", "O total recebido excede o limite permitido", "Die Summe der Zahlungseingänge überschreitet den Höchstbetrag")
add("名称过长", "The name is too long", "名称が長すぎます", "Le nom est trop long", "El nombre es demasiado largo", "Слишком длинное название", "O nome é muito longo", "Der Name ist zu lang")
add("课时最多两位小数", "Enter class hours to at most two decimal places", "授業時間は小数第2位までで入力してください", "Le nombre d’heures de cours accepte deux décimales au maximum", "Indique las horas de clase con un máximo de dos decimales", "Укажите часы занятий с точностью до двух знаков после запятой", "Informe as horas de aula com até duas casas decimais", "Geben Sie die Unterrichtsstunden mit höchstens zwei Nachkommastellen an")
add("科目名称过长", "The subject name is too long", "科目名が長すぎます", "Le nom de la matière est trop long", "El nombre de la asignatura es demasiado largo", "Слишком длинное название дисциплины", "O nome da disciplina é muito longo", "Der Fachname ist zu lang")
add("VIP 数量须为 1，请填写课时", "Set the VIP quantity to 1 and enter the class hours", "VIPの数量を1にし、授業時間を入力してください", "Fixez la quantité VIP à 1 et indiquez le nombre d’heures de cours", "Indique 1 como cantidad VIP e introduzca las horas de clase", "Укажите количество VIP-пакетов 1 и введите число часов занятий", "Defina a quantidade VIP como 1 e informe as horas de aula", "Setzen Sie die VIP-Menge auf 1 und geben Sie die Unterrichtsstunden an")
add("合计金额超出范围", "The total exceeds the allowed limit", "合計金額が上限を超えています", "Le total dépasse la limite autorisée", "El total supera el límite permitido", "Общая сумма превышает допустимый предел", "O valor total excede o limite permitido", "Der Gesamtbetrag überschreitet den Höchstbetrag")
add("订单明细编号或类型无效", "Invalid order item ID or type", "注文明細の番号または種別が無効です", "Identifiant ou type de ligne de commande invalide", "El identificador o el tipo de línea del pedido no es válido", "Неверный номер или тип позиции заказа", "Código ou tipo de item do pedido inválido", "Ungültige Nummer oder ungültiger Typ der Auftragsposition")
add("商品不存在、已停用或不属于当前校区", "The product does not exist, is inactive or belongs to another campus", "商品が存在しないか、無効になっているか、現在の校舎の取扱商品ではありません", "Le produit n’existe pas, est désactivé ou ne relève pas de ce campus", "El producto no existe, está desactivado o no pertenece a este campus", "Товар не существует, отключён или не относится к этому филиалу", "O produto não existe, está inativo ou não pertence a esta unidade", "Das Produkt existiert nicht, ist deaktiviert oder gehört nicht zu diesem Standort")
add("请选择在职老师", "Select a currently employed teacher", "在職中の教員を選択してください", "Sélectionnez un enseignant en poste", "Seleccione un docente en activo", "Выберите работающего в школе преподавателя", "Selecione um professor em atividade", "Wählen Sie eine derzeit beschäftigte Lehrkraft aus")
add("课时包已使用或仍有课次，无法删除", "This lesson package has been used or still has scheduled lessons and cannot be deleted", "使用済みまたは授業予定が残っているため、この授業パックは削除できません", "Impossible de supprimer ce forfait déjà utilisé ou comportant encore des séances", "No se puede eliminar el paquete de horas porque ya se ha utilizado o aún tiene clases programadas", "Нельзя удалить пакет часов: он уже использован или ещё есть запланированные занятия", "Não é possível excluir o pacote de horas porque ele já foi usado ou ainda tem aulas agendadas", "Das Stundenpaket wurde bereits genutzt oder enthält noch Termine und kann nicht gelöscht werden")
add("课时包已删除，不能修改课时", "The lesson package was deleted. Its hours cannot be changed", "授業パックが削除されたため、授業時間を変更できません", "Le forfait a été supprimé. Le nombre d’heures ne peut plus être modifié", "No se pueden cambiar las horas porque se eliminó el paquete", "Пакет удалён, изменить число часов нельзя", "O pacote foi excluído. Não é possível alterar as horas", "Das Stundenpaket wurde gelöscht. Die Stundenzahl kann nicht geändert werden")
add("课时不能低于已用和待确认课时之和", "Total hours cannot be less than the sum of used hours and hours awaiting confirmation", "授業時間は使用済みと確定待ちの時間の合計以上にしてください", "Le total des heures ne peut pas être inférieur à la somme des heures utilisées et en attente de confirmation", "El total de horas no puede ser inferior a la suma de las utilizadas y las pendientes de confirmación", "Общее число часов не может быть меньше суммы использованных и ожидающих подтверждения часов", "O total de horas não pode ser menor que a soma das horas usadas e das que aguardam confirmação", "Die Stundenzahl darf nicht unter der Summe der genutzten und der noch zu bestätigenden Stunden liegen")
add("标题过长", "The title is too long", "タイトルが長すぎます", "Le titre est trop long", "El título es demasiado largo", "Слишком длинный заголовок", "O título é muito longo", "Der Titel ist zu lang")
add("报价不存在", "Quote not found", "見積が見つかりません", "Devis introuvable", "No se encontró el presupuesto", "Смета не найдена", "Orçamento não encontrado", "Angebot nicht gefunden")
add("已转订单的报价不可修改", "A quote converted to an order cannot be edited", "受注済みの見積は変更できません", "Un devis converti en commande ne peut plus être modifié", "No se puede modificar un presupuesto convertido en pedido", "Смету, преобразованную в заказ, нельзя изменить", "Não é possível alterar um orçamento convertido em pedido", "In Aufträge umgewandelte Angebote können nicht bearbeitet werden")
add("还有 {0} 份必交材料未确认，是否继续提交审查？", "Required documents still unconfirmed: {0}. Submit for review anyway?", "未確認の必須書類が{0}件あります。このまま審査に回しますか？", "Pièces obligatoires non validées : {0}. Soumettre quand même le dossier à l’examen ?", "Documentos obligatorios sin confirmar: {0}. ¿Enviar a revisión de todos modos?", "Не подтверждено обязательных документов: {0}. Всё равно отправить на проверку?", "Documentos obrigatórios sem confirmação: {0}. Enviar para análise mesmo assim?", "Noch unbestätigte Pflichtunterlagen: {0}. Trotzdem zur Prüfung vorlegen?")
add("还有 {0} 份必交材料未确认，请先确认或填写原因", "Required documents still unconfirmed: {0}. Confirm them or enter a reason first.", "未確認の必須書類が{0}件あります。先に書類を確認するか、理由を入力してください。", "Pièces obligatoires non validées : {0}. Validez-les ou indiquez un motif avant de continuer.", "Documentos obligatorios sin confirmar: {0}. Confírmelos o indique el motivo antes de continuar.", "Не подтверждено обязательных документов: {0}. Сначала подтвердите их или укажите причину.", "Documentos obrigatórios sem confirmação: {0}. Confirme os documentos ou informe o motivo antes de continuar.", "Noch unbestätigte Pflichtunterlagen: {0}. Bestätigen Sie diese zuerst oder geben Sie einen Grund an.")

// 入学表单：按字段匹配，{0} 由翻译器递归解析为校验提示。
add("姓名：{0}", "Name: {0}", "氏名：{0}", "Nom : {0}", "Nombre: {0}", "Имя: {0}", "Nome: {0}", "Name: {0}")
add("原文名：{0}", "Name in original script: {0}", "氏名（原語表記）：{0}", "Nom en écriture d’origine : {0}", "Nombre en escritura original: {0}", "Имя в оригинальном написании: {0}", "Nome na escrita original: {0}", "Name in Originalschrift: {0}")
add("国籍：{0}", "Nationality: {0}", "国籍：{0}", "Nationalité : {0}", "Nacionalidad: {0}", "Гражданство: {0}", "Nacionalidade: {0}", "Staatsangehörigkeit: {0}")
add("性别：{0}", "Gender: {0}", "性別：{0}", "Sexe : {0}", "Sexo: {0}", "Пол: {0}", "Sexo: {0}", "Geschlecht: {0}")
add("生日：{0}", "Date of birth: {0}", "生年月日：{0}", "Date de naissance : {0}", "Fecha de nacimiento: {0}", "Дата рождения: {0}", "Nascimento: {0}", "Geburtsdatum: {0}")
add("邮箱：{0}", "Email: {0}", "メール：{0}", "Courriel : {0}", "Correo: {0}", "Эл. почта: {0}", "E-mail: {0}", "E-Mail: {0}")
add("电话：{0}", "Phone: {0}", "電話：{0}", "Téléphone : {0}", "Teléfono: {0}", "Телефон: {0}", "Telefone: {0}", "Telefon: {0}")
add("语言：{0}", "Language: {0}", "言語：{0}", "Langue : {0}", "Idioma: {0}", "Язык: {0}", "Idioma: {0}", "Sprache: {0}")
add("最终学历：{0}", "Highest qualification: {0}", "最終学歴：{0}", "Dernier diplôme : {0}", "Nivel educativo: {0}", "Уровень образования: {0}", "Escolaridade: {0}", "Höchster Abschluss: {0}")
add("毕业学校：{0}", "School attended: {0}", "出身校：{0}", "École d’origine : {0}", "Centro de estudios: {0}", "Учебное заведение: {0}", "Instituição de ensino: {0}", "Abschlussschule: {0}")
add("毕业年月：{0}", "Graduation month: {0}", "卒業年月：{0}", "Mois du diplôme : {0}", "Mes de graduación: {0}", "Месяц выпуска: {0}", "Mês de conclusão: {0}", "Abschlussmonat: {0}")
add("日语学习机构：{0}", "Japanese school: {0}", "日本語教育機関：{0}", "École de japonais : {0}", "Escuela de japonés: {0}", "Школа японского языка: {0}", "Escola de japonês: {0}", "Japanischschule: {0}")
add("日语学习时长：{0}", "Japanese study hours: {0}", "日本語学習時間：{0}", "Heures de japonais : {0}", "Horas de japonés: {0}", "Часы японского языка: {0}", "Horas de japonês: {0}", "Japanischstunden: {0}")
add("日语考试：{0}", "Japanese tests: {0}", "日本語試験：{0}", "Tests de japonais : {0}", "Exámenes de japonés: {0}", "Экзамены по японскому: {0}", "Exames de japonês: {0}", "Japanischprüfungen: {0}")
add("预定在籍期间：{0}", "Planned study period: {0}", "在籍予定期間：{0}", "Durée prévue : {0}", "Duración prevista: {0}", "Срок обучения: {0}", "Duração prevista: {0}", "Geplante Studiendauer: {0}")
add("希望课程：{0}", "Preferred course: {0}", "希望コース：{0}", "Cours souhaité : {0}", "Curso deseado: {0}", "Желаемый курс: {0}", "Curso desejado: {0}", "Wunschkurs: {0}")
add("来源机构：{0}", "Referring organization: {0}", "紹介元機関：{0}", "Organisme d’origine : {0}", "Institución de origen: {0}", "Направляющая организация: {0}", "Instituição de origem: {0}", "Vermittelnde Einrichtung: {0}")
add("负责人：{0}", "Owner: {0}", "担当者：{0}", "Responsable : {0}", "Responsable: {0}", "Ответственный: {0}", "Responsável: {0}", "Zuständig: {0}")
add("渠道：{0}", "Channel: {0}", "経路：{0}", "Canal : {0}", "Canal: {0}", "Канал: {0}", "Canal: {0}", "Kanal: {0}")
add("入学期：{0}", "Intake term: {0}", "入学期：{0}", "Rentrée : {0}", "Periodo de ingreso: {0}", "Период набора: {0}", "Período de ingresso: {0}", "Aufnahmetermin: {0}")
add("校区：{0}", "Campus: {0}", "キャンパス：{0}", "Campus : {0}", "Campus: {0}", "Филиал: {0}", "Unidade: {0}", "Standort: {0}")
add("募集定员：{0}", "Capacity: {0}", "募集定員：{0}", "Capacité : {0}", "Cupo: {0}", "Количество мест: {0}", "Vagas: {0}", "Plätze: {0}")
add("入学日：{0}", "Start date: {0}", "入学日：{0}", "Date de rentrée : {0}", "Fecha de ingreso: {0}", "Дата поступления: {0}", "Data de ingresso: {0}", "Aufnahmedatum: {0}")
add("资料截止日：{0}", "Document deadline: {0}", "書類締切日：{0}", "Date limite des pièces : {0}", "Plazo de documentos: {0}", "Срок подачи документов: {0}", "Prazo dos documentos: {0}", "Dokumentenfrist: {0}")
add("入管提交预定日：{0}", "Planned immigration filing date: {0}", "入管提出予定日：{0}", "Date prévue de dépôt à l’immigration : {0}", "Fecha prevista de presentación ante Inmigración: {0}", "Плановая дата подачи в миграционную службу: {0}", "Data prevista de envio à imigração: {0}", "Geplante Einreichung bei der Einwanderungsbehörde: {0}")
add("材料条目：{0}", "Document list: {0}", "提出書類一覧：{0}", "Liste des pièces : {0}", "Lista de documentos: {0}", "Список документов: {0}", "Lista de documentos: {0}", "Dokumentenliste: {0}")
add("适用国籍：{0}", "Applicable nationalities: {0}", "対象国籍：{0}", "Nationalités concernées : {0}", "Nacionalidades aplicables: {0}", "Гражданства, к которым применяется шаблон: {0}", "Nacionalidades aplicáveis: {0}", "Geltende Staatsangehörigkeiten: {0}")
add("类别：{0}", "Category: {0}", "区分：{0}", "Catégorie : {0}", "Categoría: {0}", "Категория: {0}", "Categoria: {0}", "Kategorie: {0}")
add("入管提交日：{0}", "Immigration filing date: {0}", "入管申請日：{0}", "Dépôt à l’immigration : {0}", "Fecha de solicitud del COE: {0}", "Дата подачи на COE: {0}", "Pedido de COE: {0}", "Antrag bei der Einwanderungsbehörde: {0}")
add("受理番号：{0}", "Receipt number: {0}", "受付番号：{0}", "Numéro de dossier : {0}", "Número de recepción: {0}", "Номер заявления: {0}", "Número de protocolo: {0}", "Aktenzeichen: {0}")
add("管辖入管局：{0}", "Immigration office: {0}", "管轄入管局：{0}", "Bureau d’immigration : {0}", "Oficina de inmigración: {0}", "Миграционное бюро: {0}", "Escritório de imigração: {0}", "Einwanderungsbehörde: {0}")
add("COE 交付日：{0}", "COE issue date: {0}", "COE交付日：{0}", "Délivrance du COE : {0}", "Emisión del COE: {0}", "Дата выдачи COE: {0}", "Emissão do COE: {0}", "COE-Ausstellung: {0}")
add("有效期：{0}", "COE expiry: {0}", "COE有効期限：{0}", "Expiration du COE : {0}", "Vencimiento del COE: {0}", "Срок действия COE: {0}", "Validade do COE: {0}", "COE gültig bis: {0}")
add("学费缴纳日：{0}", "Tuition payment date: {0}", "学費納入日：{0}", "Date de paiement des frais de scolarité : {0}", "Fecha de pago de la matrícula: {0}", "Дата оплаты обучения: {0}", "Data de pagamento do curso: {0}", "Zahlungsdatum des Schulgelds: {0}")
add("学费金额：{0}", "Tuition amount: {0}", "学費：{0}", "Frais de scolarité : {0}", "Importe de matrícula: {0}", "Плата за обучение: {0}", "Valor do curso: {0}", "Schulgeld: {0}")
add("学费备注：{0}", "Tuition notes: {0}", "学費備考：{0}", "Notes sur les frais : {0}", "Notas del pago: {0}", "Примечание об оплате: {0}", "Notas do pagamento: {0}", "Zahlungsnotiz: {0}")
add("签证申请日：{0}", "Visa application date: {0}", "ビザ申請日：{0}", "Demande de visa : {0}", "Solicitud de visa: {0}", "Дата подачи на визу: {0}", "Pedido de visto: {0}", "Visumantrag: {0}")
add("签证发给日：{0}", "Visa issue date: {0}", "ビザ発給日：{0}", "Délivrance du visa : {0}", "Emisión de visa: {0}", "Дата выдачи визы: {0}", "Emissão do visto: {0}", "Visumerteilung: {0}")
add("预计入境日：{0}", "Expected arrival: {0}", "入国予定日：{0}", "Arrivée prévue : {0}", "Llegada prevista: {0}", "Ожидаемый въезд: {0}", "Chegada prevista: {0}", "Geplante Einreise: {0}")
add("实际入境日：{0}", "Actual arrival: {0}", "入国日：{0}", "Arrivée réelle : {0}", "Llegada real: {0}", "Дата въезда: {0}", "Chegada efetiva: {0}", "Einreisedatum: {0}")
add("经费支付人：{0}", "Person covering expenses: {0}", "経費支弁者：{0}", "Personne prenant en charge les frais : {0}", "Responsable de los pagos: {0}", "Плательщик: {0}", "Responsável financeiro: {0}", "Kostenträger: {0}")
add("关系：{0}", "Relationship: {0}", "続柄：{0}", "Lien de parenté : {0}", "Parentesco: {0}", "Родство: {0}", "Parentesco: {0}", "Verhältnis: {0}")
add("收入：{0}", "Annual income: {0}", "年収：{0}", "Revenu annuel : {0}", "Ingresos anuales: {0}", "Годовой доход: {0}", "Renda anual: {0}", "Jahreseinkommen: {0}")
add("存款：{0}", "Savings: {0}", "預金残高：{0}", "Épargne : {0}", "Ahorros: {0}", "Сбережения: {0}", "Poupança: {0}", "Guthaben: {0}")
add("收入币种：{0}", "Income currency: {0}", "年収の通貨：{0}", "Devise du revenu : {0}", "Moneda de ingresos: {0}", "Валюта дохода: {0}", "Moeda da renda: {0}", "Einkommenswährung: {0}")
add("存款币种：{0}", "Savings currency: {0}", "預金の通貨：{0}", "Devise de l’épargne : {0}", "Moneda de ahorros: {0}", "Валюта сбережений: {0}", "Moeda da poupança: {0}", "Guthabenwährung: {0}")
add("单位：{0}", "Employer: {0}", "勤務先：{0}", "Employeur : {0}", "Empresa: {0}", "Работодатель: {0}", "Empregador: {0}", "Arbeitgeber: {0}")
add("职业：{0}", "Occupation: {0}", "職業：{0}", "Profession : {0}", "Profesión: {0}", "Профессия: {0}", "Profissão: {0}", "Beruf: {0}")
add("状态：{0}", "Status: {0}", "状態：{0}", "État : {0}", "Estado: {0}", "Статус: {0}", "Estado: {0}", "Status: {0}")
add("原因：{0}", "Reason: {0}", "理由：{0}", "Motif : {0}", "Motivo: {0}", "Причина: {0}", "Motivo: {0}", "Grund: {0}")
add("备注：{0}", "Internal notes: {0}", "内部メモ：{0}", "Notes internes : {0}", "Notas internas: {0}", "Внутренние заметки: {0}", "Notas internas: {0}", "Interne Notizen: {0}")
add("日期：{0}", "Date: {0}", "日付：{0}", "Date : {0}", "Fecha: {0}", "Дата: {0}", "Data: {0}", "Datum: {0}")
add("考官：{0}", "Examiner: {0}", "試験官：{0}", "Examinateur : {0}", "Examinador: {0}", "Экзаменатор: {0}", "Examinador: {0}", "Prüfer: {0}")
add("选考方式：{0}", "Screening method: {0}", "選考方法：{0}", "Mode de sélection : {0}", "Método de selección: {0}", "Метод отбора: {0}", "Método de seleção: {0}", "Auswahlverfahren: {0}")
add("结论：{0}", "Result: {0}", "判定：{0}", "Résultat : {0}", "Resultado: {0}", "Результат: {0}", "Resultado: {0}", "Ergebnis: {0}")
add("分数：{0}", "Score: {0}", "得点：{0}", "Note : {0}", "Puntos: {0}", "Баллы: {0}", "Pontuação: {0}", "Punkte: {0}")
add("补正意见：{0}", "Requested corrections: {0}", "差戻し時の修正指示：{0}", "Corrections demandées : {0}", "Correcciones solicitadas: {0}", "Требуемые исправления: {0}", "Correções solicitadas: {0}", "Korrekturhinweise: {0}")
add("预定班级：{0}", "Planned class: {0}", "配属予定クラス：{0}", "Classe prévue : {0}", "Clase prevista: {0}", "Предполагаемая группа: {0}", "Turma prevista: {0}", "Vorgesehene Klasse: {0}")
add("在留卡后四位：{0}", "Last four digits of the residence card number: {0}", "在留カード番号の下4桁：{0}", "Quatre derniers chiffres du numéro de carte de séjour : {0}", "Últimos cuatro dígitos de la tarjeta de residencia: {0}", "Последние четыре цифры номера карты резидента: {0}", "Últimos quatro dígitos do número do cartão de residência: {0}", "Letzte vier Ziffern der Aufenthaltskartennummer: {0}")
add("地址：{0}", "Address: {0}", "住所：{0}", "Adresse : {0}", "Dirección: {0}", "Адрес: {0}", "Endereço: {0}", "Adresse: {0}")
add("发送日：{0}", "COE sent on: {0}", "COE送付日：{0}", "Envoi du COE : {0}", "Envío del COE: {0}", "Дата отправки COE: {0}", "Envio do COE: {0}", "COE versandt am: {0}")
add("快递单号：{0}", "Tracking number: {0}", "追跡番号：{0}", "Numéro de suivi : {0}", "Número de seguimiento: {0}", "Трек-номер: {0}", "Código de rastreio: {0}", "Sendungsnummer: {0}")
add("交付方式：{0}", "Issue format: {0}", "交付方法：{0}", "Mode de délivrance : {0}", "Formato de emisión: {0}", "Форма выдачи: {0}", "Forma de emissão: {0}", "Ausstellungsform: {0}")
add("航班：{0}", "Flight: {0}", "便名：{0}", "Vol : {0}", "Vuelo: {0}", "Рейс: {0}", "Voo: {0}", "Flug: {0}")
add("到达机场：{0}", "Arrival airport: {0}", "到着空港：{0}", "Aéroport d’arrivée : {0}", "Aeropuerto de llegada: {0}", "Аэропорт прибытия: {0}", "Aeroporto de chegada: {0}", "Ankunftsflughafen: {0}")
add("填写内容：{0}", "Input: {0}", "入力内容：{0}", "Saisie : {0}", "Datos introducidos: {0}", "Введённые данные: {0}", "Dados informados: {0}", "Eingabe: {0}")
add("材料名称：{0}", "Document name: {0}", "書類名：{0}", "Nom du document : {0}", "Nombre del documento: {0}", "Название документа: {0}", "Nome do documento: {0}", "Dokumentname: {0}")
add("名称：{0}", "Name: {0}", "名称：{0}", "Nom : {0}", "Nombre: {0}", "Название: {0}", "Nome: {0}", "Bezeichnung: {0}")
add("请检查填写内容", "Check your entry", "入力内容を確認してください", "Vérifiez votre saisie", "Revise los datos introducidos", "Проверьте введённые данные", "Confira os dados informados", "Überprüfen Sie Ihre Eingabe")
add("请从列表中选择", "Select an option from the list", "一覧から選択してください", "Sélectionnez une option dans la liste", "Seleccione una opción de la lista", "Выберите вариант из списка", "Selecione uma opção da lista", "Wählen Sie einen Eintrag aus der Liste")
add("请输入有效的邮箱地址", "Enter a valid email address", "正しいメールアドレスを入力してください", "Saisissez une adresse e-mail valide", "Introduzca un correo electrónico válido", "Укажите корректный адрес электронной почты", "Digite um endereço de e-mail válido", "Geben Sie eine gültige E-Mail-Adresse ein")
add("不能超过 {0}", "Must not exceed {0}", "上限は{0}です", "La limite est de {0}", "No puede superar {0}", "Допустимый максимум: {0}", "O limite é {0}", "Der Höchstwert beträgt {0}")
add("请选择有效日期", "Select a valid date", "有効な日付を選択してください", "Sélectionnez une date valide", "Seleccione una fecha válida", "Выберите допустимую дату", "Selecione uma data válida", "Wählen Sie ein gültiges Datum")
add("请填写有效内容", "Enter a valid value", "有効な値を入力してください", "Saisissez une valeur valide", "Introduzca un valor válido", "Введите допустимое значение", "Informe um valor válido", "Geben Sie einen gültigen Wert ein")
add('这节课不能设置重复', 'This lesson cannot be repeated.', 'この授業は繰り返しにできません。', 'Ce cours ne peut pas être répété.', 'No se puede repetir esta clase.', 'Для этого занятия нельзя задать повтор.', 'Não é possível repetir esta aula.', 'Dieser Termin kann nicht wiederholt werden.')
add('只有 VIP 可以排到课时用完', 'Only VIP lessons can use all remaining hours.', '残り時間を使い切る設定はVIPのみです。', 'Seuls les cours VIP peuvent utiliser toutes les heures restantes.', 'Solo las clases VIP pueden agotar las horas restantes.', 'Только для VIP можно использовать все оставшиеся часы.', 'Só aulas VIP podem usar todas as horas restantes.', 'Nur VIP-Kurse können alle Reststunden nutzen.')
add('剩余课时不够排一节课', 'Not enough hours left for one lesson.', '残り時間が1回分に足りません。', 'Il ne reste pas assez d’heures pour un cours.', 'No quedan horas suficientes para una clase.', 'Остатка часов не хватает на одно занятие.', 'Não há horas suficientes para uma aula.', 'Die Reststunden reichen nicht für einen Termin.')
add('有时段刚被占用，请重新确认', 'A slot was just taken. Check again.', '予約が入りました。もう一度確認してください。', 'Un créneau vient d’être pris. Vérifiez à nouveau.', 'Se acaba de ocupar un horario. Revísalo.', 'Время уже заняли. Проверьте ещё раз.', 'Um horário acabou de ser ocupado. Confira novamente.', 'Ein Termin wurde gerade belegt. Bitte erneut prüfen.')

// 课程变动通知、课前提醒与日历订阅
add('新排课程：{0}', 'New lesson: {0}', '授業の追加：{0}', 'Nouveau cours : {0}', 'Nueva clase: {0}', 'Новое занятие: {0}', 'Nova aula: {0}', 'Neue Stunde: {0}')
add('课程取消：{0}', 'Lesson cancelled: {0}', '休講：{0}', 'Cours annulé : {0}', 'Clase cancelada: {0}', 'Занятие отменено: {0}', 'Aula cancelada: {0}', 'Stunde entfällt: {0}')
add('课程调整：{0}', 'Lesson changed: {0}', '授業の変更：{0}', 'Cours modifié : {0}', 'Clase modificada: {0}', 'Изменение занятия: {0}', 'Aula alterada: {0}', 'Stunde geändert: {0}')
add('课程不再由你授课：{0}', 'You no longer teach this lesson: {0}', '担当を外れた授業：{0}', 'Cours qui ne vous est plus attribué : {0}', 'Clase que ya no impartes: {0}', 'Вы больше не ведёте занятие: {0}', 'Aula que não é mais sua: {0}', 'Stunde nicht mehr bei Ihnen: {0}')
add('课程变动：{0}', 'Schedule changes: {0}', '時間割の変更：{0}', 'Modifications du planning : {0}', 'Cambios de horario: {0}', 'Изменения в расписании: {0}', 'Alterações no horário: {0}', 'Stundenplanänderungen: {0}')
add('课前提醒：{0}', 'Upcoming lessons: {0}', '授業のお知らせ：{0}', 'Prochains cours : {0}', 'Próximas clases: {0}', 'Ближайшие занятия: {0}', 'Próximas aulas: {0}', 'Anstehende Stunden: {0}')
add('共 {0} 节', '{0} lessons', '全{0}回', '{0} cours', '{0} clases', 'занятий: {0}', '{0} aulas', '{0} Stunden')
add('新增：{0}', 'New: {0}', '追加：{0}', 'Nouveau : {0}', 'Nueva: {0}', 'Новое: {0}', 'Nova: {0}', 'Neu: {0}')
add('取消：{0}', 'Cancelled: {0}', '休講：{0}', 'Annulé : {0}', 'Cancelada: {0}', 'Отменено: {0}', 'Cancelada: {0}', 'Entfällt: {0}')
add('调整：{0}', 'Changed: {0}', '変更：{0}', 'Modifié : {0}', 'Modificada: {0}', 'Изменено: {0}', 'Alterada: {0}', 'Geändert: {0}')
add('不再由你授课：{0}', 'No longer yours: {0}', '担当解除：{0}', 'Plus à vous : {0}', 'Ya no es tuya: {0}', 'Больше не ваше: {0}', 'Não é mais sua: {0}', 'Nicht mehr Ihre: {0}')
add('另有 {0} 节，请在课表中查看', '{0} more. See your timetable', 'ほか{0}回。時間割で確認してください', '{0} de plus. Consultez votre emploi du temps', '{0} más. Consulta tu horario', 'И ещё {0}. Смотрите расписание', 'Mais {0}. Consulte seu horário', '{0} weitere. Siehe Stundenplan')
add('链接无效或已停用', 'The link is invalid or has been turned off', 'リンクが無効か、停止されています', 'Le lien est invalide ou a été désactivé', 'El enlace no es válido o se ha desactivado', 'Ссылка недействительна или отключена', 'O link é inválido ou foi desativado', 'Der Link ist ungültig oder deaktiviert')

add('功能未启用', 'This feature is disabled', 'この機能は無効です', 'Fonction désactivée', 'Función desactivada', 'Функция отключена', 'Recurso desativado', 'Funktion deaktiviert')
add('请求书 / 领收书设置（开具方、收款账户、编号）', 'Invoice and receipt settings (issuer, bank details, numbering)', '請求書・領収書設定（発行者・振込先・採番）', 'Paramètres des factures et reçus (émetteur, banque, numérotation)', 'Ajustes de facturas y recibos (emisor, cuenta bancaria y numeración)', 'Настройки счетов и квитанций (организация, реквизиты, нумерация)', 'Configurar faturas e recibos (emissor, conta bancária e numeração)', 'Rechnungs- und Quittungseinstellungen (Aussteller, Bankverbindung, Nummerierung)')
add('学费缴纳提醒', 'Tuition payment reminder', '学費納付のお知らせ', 'Rappel de paiement des frais de scolarité', 'Recordatorio de pago de matrícula', 'Напоминание об оплате обучения', 'Lembrete de pagamento das mensalidades', 'Erinnerung an die Zahlung der Schulgebühren')
add('有新的领收书', 'New receipt available', '領収書が発行されました', 'Nouveau reçu disponible', 'Nuevo recibo disponible', 'Выдана новая квитанция', 'Novo recibo disponível', 'Neue Quittung verfügbar')
add('有新的请求书', 'New invoice available', '請求書が発行されました', 'Nouvelle facture disponible', 'Nueva factura disponible', 'Выставлен новый счёт', 'Nova fatura disponível', 'Neue Rechnung verfügbar')
add('请填写作废原因', 'Enter a reason for voiding', '無効にする理由を入力してください', 'Indiquez le motif d’invalidation', 'Indica el motivo de anulación', 'Укажите причину аннулирования', 'Informe o motivo da invalidação', 'Grund für die Entwertung angeben')
add('分期合计与应收不符，请先调整分期计划', 'Installments do not match the amount due. Adjust the payment plan first.', '分割額の合計が請求額と一致しません。先に分割払いの予定を修正してください。', 'Le total des échéances diffère du montant dû. Corrigez d’abord l’échéancier.', 'Las cuotas no suman el importe adeudado. Ajusta primero el plan de pagos.', 'Сумма платежей не совпадает с суммой к оплате. Исправьте график платежей.', 'As parcelas não somam o valor devido. Ajuste o plano de pagamento.', 'Die Ratensumme stimmt nicht mit dem Sollbetrag überein. Bitte zuerst den Ratenplan anpassen.')
add('明细合计与单据金额不符', 'Items do not add up to the document total', '明細の合計が書類の金額と一致しません', 'Le total des lignes diffère du montant de la pièce', 'La suma de los conceptos no coincide con el total', 'Сумма строк не совпадает с итогом документа', 'A soma dos itens difere do total do documento', 'Die Positionen ergeben nicht den Belegbetrag')
add('本年度编号已用完', 'No document numbers left for this year', '今年度の発行番号を使い切りました', 'Tous les numéros de l’année sont utilisés', 'Se han agotado los números de este año', 'Номера на этот год закончились', 'A numeração deste ano se esgotou', 'Alle Belegnummern für dieses Jahr sind vergeben')
add('订单已变更，请刷新后重试', 'Order changed. Refresh and try again.', '注文が変更されました。再読み込みしてやり直してください。', 'Commande modifiée. Actualisez et réessayez.', 'El pedido ha cambiado. Actualiza la página y vuelve a intentarlo.', 'Заказ изменён. Обновите страницу и повторите попытку.', 'O pedido mudou. Atualize a página e tente novamente.', 'Bestellung geändert. Seite neu laden und erneut versuchen.')
add('单据已变更，请刷新后重试', 'Document changed. Refresh and try again.', '書類が変更されました。再読み込みしてやり直してください。', 'Pièce modifiée. Actualisez et réessayez.', 'El documento ha cambiado. Actualiza la página y vuelve a intentarlo.', 'Документ изменён. Обновите страницу и повторите попытку.', 'O documento mudou. Atualize a página e tente novamente.', 'Beleg geändert. Seite neu laden und erneut versuchen.')
add('单据已作废', 'Document already voided', 'この書類はすでに無効です', 'Pièce déjà invalidée', 'El documento ya está anulado', 'Документ уже аннулирован', 'Documento já invalidado', 'Beleg bereits ungültig')
add('请先填写开具方信息', 'Enter issuer details first', '先に発行者情報を入力してください', 'Renseignez d’abord l’émetteur', 'Introduce primero los datos del emisor', 'Сначала укажите данные организации', 'Informe primeiro os dados do emissor', 'Zuerst Ausstellerdaten eingeben')
add('订单无待缴金额', 'Nothing is due on this order', 'この注文に未納額はありません', 'Aucun solde dû sur cette commande', 'No hay saldo pendiente en este pedido', 'По этому заказу нет задолженности', 'Não há saldo em aberto neste pedido', 'Für diese Bestellung ist kein Betrag offen')
add('该期不存在或已付清', 'Installment not found or already paid', '該当する回がないか、支払い済みです', 'Échéance introuvable ou déjà réglée', 'La cuota no existe o ya está pagada', 'Взнос не найден или уже оплачен', 'Parcela inexistente ou já quitada', 'Rate nicht gefunden oder bereits bezahlt')
add('金额须大于零且不能超过未收金额', 'Amount must be positive and cannot exceed the outstanding balance', '金額は0より大きく、未収残高以下にしてください', 'Le montant doit être positif et ne pas dépasser le solde dû', 'El importe debe ser positivo y no superar el saldo pendiente', 'Сумма должна быть больше нуля и не превышать остаток к оплате', 'O valor deve ser positivo e não pode ultrapassar o saldo em aberto', 'Betrag muss positiv sein und darf den offenen Betrag nicht übersteigen')
add('该缴费已开领收书', 'A receipt has already been issued for this payment', 'この入金の領収書は発行済みです', 'Un reçu a déjà été émis pour ce paiement', 'Ya se emitió un recibo para este pago', 'Квитанция по этому платежу уже выдана', 'Já foi emitido um recibo para este pagamento', 'Für diese Zahlung wurde bereits eine Quittung ausgestellt')
add('非日元单据不能选择内税 10%', 'The 10% tax-inclusive option is only available for JPY documents', '10%（税込）は日本円の書類でのみ選択できます', 'L’option 10 % TTC est réservée aux pièces en yens', 'La opción del 10 % incluido solo se admite en yenes', 'Включить налог 10 % можно только в документах в иенах', 'A opção de 10% incluídos só vale para documentos em ienes', '„Inkl. 10 % Steuer“ ist nur für Belege in Yen verfügbar')
add('只能补发领收书', 'Only receipts can be reissued', '再発行できるのは領収書のみです', 'Seuls les reçus peuvent être réémis', 'Solo se pueden reemitir recibos', 'Повторно можно выдать только квитанцию', 'Só é possível reemitir recibos', 'Nur Quittungen können neu ausgestellt werden')
add('待开项目已变更，请刷新', 'Items awaiting invoicing changed. Refresh the page.', '未発行の項目が変更されました。再読み込みしてください。', 'Les éléments à facturer ont changé. Actualisez la page.', 'Han cambiado los conceptos por facturar. Actualiza la página.', 'Список к выставлению изменился. Обновите страницу.', 'Os itens a faturar mudaram. Atualize a página.', 'Abzurechnende Posten geändert. Seite neu laden.')
add('登録番号应为 T 加 13 位数字', 'Use T followed by 13 digits for the registration number', '登録番号はTに続けて数字13桁を入力してください', 'Le numéro d’enregistrement doit comporter un T suivi de 13 chiffres', 'El número de registro debe ser una T seguida de 13 dígitos', 'Регистрационный номер: T и 13 цифр', 'O número de registro deve ter T seguido de 13 dígitos', 'Registrierungsnummer: T gefolgt von 13 Ziffern')
add('请上传角印图片', 'Upload an image of the square seal', '角印の画像をアップロードしてください', 'Importez une image du sceau carré', 'Sube una imagen del sello cuadrado', 'Загрузите изображение квадратной печати', 'Envie a imagem do carimbo quadrado', 'Bild des quadratischen Stempels hochladen')
add('只能修改本校区设置', 'You can only edit your own campus settings', '所属校舎の設定のみ変更できます', 'Vous ne pouvez modifier que les paramètres de votre campus', 'Solo puedes modificar los ajustes de tu campus', 'Можно менять настройки только своего кампуса', 'Só é possível alterar as configurações do próprio campus', 'Nur Einstellungen des eigenen Standorts können geändert werden')
add('补发', 'Reissue', '再発行', 'Réémettre', 'Reemitir', 'Выдать повторно', 'Reemitir', 'Neu ausstellen')
add('重新开具', 'Issued again', '再度発行', 'Nouvelle émission', 'Nueva emisión', 'Выдан заново', 'Nova emissão', 'Erneut ausgestellt')
add('已并入 #{0}', 'Merged into #{0}', '#{0}に統合しました', 'Fusionné avec le nº {0}', 'Se ha integrado en #{0}', 'Объединено с № {0}', 'Incorporado a #{0}', 'Mit Nr. {0} zusammengeführt')
add('打工时间超过上限', 'Part-time work limit exceeded', 'アルバイト時間が上限を超えました', 'Plafond d’heures de travail à temps partiel dépassé', 'Se ha superado el límite de trabajo a tiempo parcial', 'Превышен лимит часов подработки', 'Limite de horas de trabalho parcial excedido', 'Arbeitszeitlimit für Nebenjobs überschritten')
add('更正记录后不再超时', 'Within the limit after correction', '記録の訂正により上限超過が解消されました', 'Plafond respecté après correction', 'Tras la corrección ya no se supera el límite', 'После исправления лимит не превышен', 'Após a correção, as horas estão dentro do limite', 'Nach der Korrektur liegt die Arbeitszeit wieder im erlaubten Bereich')
add('请确认上个月的打工情况', 'Confirm last month’s part-time work', '先月のアルバイト状況を確認してください', 'Confirmez votre activité à temps partiel du mois dernier', 'Confirma tu trabajo a tiempo parcial del mes pasado', 'Подтвердите сведения о подработке за прошлый месяц', 'Confirme seu trabalho parcial do mês passado', 'Bitte bestätigen Sie Ihre Nebenjobangaben für den letzten Monat')
add('预警已关闭', 'Alert already closed', 'このアラートは対応済みです', 'Alerte déjà clôturée', 'Alerta ya cerrada', 'Предупреждение уже закрыто', 'Alerta já encerrado', 'Warnung bereits geschlossen')
add('请检查休业日期', 'Check the break dates', '休業期間を確認してください', 'Vérifiez les dates des vacances', 'Revisa las fechas de vacaciones', 'Проверьте даты каникул', 'Confira as datas das férias', 'Ferientermine prüfen')
add('长期休业日期不能重叠', 'Extended breaks cannot overlap', '長期休業の期間は重複できません', 'Les périodes de vacances ne peuvent pas se chevaucher', 'Los períodos de vacaciones no pueden solaparse', 'Периоды каникул не должны пересекаться', 'Os períodos de férias não podem se sobrepor', 'Ferienzeiten dürfen sich nicht überschneiden')
add('已由老师处理，请联系老师更正', 'A teacher has already handled this. Contact them for corrections.', '教員が対応済みです。訂正は教員にご相談ください。', 'Un enseignant a déjà traité ce dossier. Contactez-le pour toute correction.', 'Un docente ya lo ha tramitado. Contacta con él para corregirlo.', 'Запись уже обработана преподавателем. Обратитесь к нему для исправления.', 'Um professor já tratou deste registro. Fale com ele para corrigi-lo.', 'Bereits von einer Lehrkraft bearbeitet. Bitte wenden Sie sich für Korrekturen an sie.')
add('批量登记最多三个月', 'Bulk entries can cover up to 3 months', '一括登録できるのは最長3か月です', 'La saisie groupée est limitée à 3 mois', 'El registro en lote abarca hasta 3 meses', 'Массовый ввод доступен за период до 3 месяцев', 'O registro em lote permite até 3 meses', 'Sammelerfassung für höchstens 3 Monate möglich')
add('请选择有效的重复日期，最多200条', 'Select valid repeat dates, up to 200 entries', '繰り返し日を正しく指定してください（最大200件）', 'Choisissez des dates de répétition valides, 200 entrées maximum', 'Elige fechas de repetición válidas, hasta 200 registros', 'Выберите допустимые даты повторения, не более 200 записей', 'Selecione datas de repetição válidas, até 200 registros', 'Gültige Wiederholungstermine auswählen, höchstens 200 Einträge')
add('请检查工作起止日期和已有班次', 'Check employment dates and existing shifts', '勤務期間と登録済みのシフトを確認してください', 'Vérifiez les dates d’emploi et les services déjà saisis', 'Revisa las fechas de empleo y los turnos registrados', 'Проверьте даты работы и внесённые смены', 'Confira o período de trabalho e os turnos registrados', 'Beschäftigungszeitraum und vorhandene Schichten prüfen')
add('最多可预定未来60天的班次', 'Shifts can be scheduled up to 60 days ahead', 'シフトは60日先まで登録できます', 'Les services peuvent être prévus jusqu’à 60 jours à l’avance', 'Puedes programar turnos con hasta 60 días de antelación', 'Смены можно планировать не более чем на 60 дней вперёд', 'É possível agendar turnos com até 60 dias de antecedência', 'Schichten können höchstens 60 Tage im Voraus geplant werden')
add('请检查班次时间及两段休息时长', 'Check shift times and both break durations', 'シフトの時間と2つの休憩時間を確認してください', 'Vérifiez les horaires du service et la durée des deux pauses', 'Revisa el horario del turno y la duración de ambos descansos', 'Проверьте время смены и длительность обоих перерывов', 'Confira o horário do turno e a duração dos dois intervalos', 'Schichtzeiten und Dauer beider Pausen prüfen')
add('班次日期不在工作期间内', 'Shift falls outside the employment period', 'シフトの日付が勤務期間外です', 'Le service est hors de la période d’emploi', 'El turno queda fuera del período de empleo', 'Смена вне периода работы', 'Turno fora do período de trabalho', 'Schicht liegt außerhalb des Beschäftigungszeitraums')
add('这段时间已经登记了其他打工', 'Another shift is already logged for this time', 'この時間帯には別のアルバイトが登録されています', 'Un autre service est déjà enregistré sur ce créneau', 'Ya hay otro turno registrado a esa hora', 'На это время уже внесена другая смена', 'Já existe outro turno nesse horário', 'Für diesen Zeitraum ist bereits eine andere Schicht erfasst')
add('不能申报未来月份', 'You cannot report a future month', '翌月以降の申告はできません', 'Impossible de déclarer un mois à venir', 'No puedes declarar meses futuros', 'Нельзя подать отчёт за будущий месяц', 'Não é possível declarar meses futuros', 'Meldungen für zukünftige Monate sind nicht möglich')
add('该月已有班次', 'Shifts are already recorded for this month', 'この月にはシフトが登録されています', 'Des services sont déjà enregistrés ce mois-ci', 'Ya hay turnos registrados ese mes', 'За этот месяц уже внесены смены', 'Já há turnos registrados nesse mês', 'Für diesen Monat sind bereits Schichten erfasst')
add('LINE 通知设置', 'LINE notification settings', 'LINE通知設定', 'Paramètres des notifications LINE', 'Ajustes de notificaciones de LINE', 'Настройки уведомлений LINE', 'Configurar notificações do LINE', 'Einstellungen für LINE-Benachrichtigungen')
add('LINE 本月消息额度已用完', 'Monthly LINE message quota reached', '今月のLINEメッセージ送信上限に達しました', 'Quota mensuel de messages LINE atteint', 'Se ha agotado el cupo mensual de mensajes de LINE', 'Месячный лимит сообщений LINE исчерпан', 'Limite mensal de mensagens do LINE atingido', 'Monatslimit für LINE-Nachrichten erreicht')
add('请先在系统设置的邮件设置中填写系统访问地址', 'Save the System URL in Email (SMTP) settings first', '先に「メール（SMTP）設定」で「システムのアクセス URL」を保存してください', 'Enregistrez d’abord l’adresse du système dans « Paramètres e-mail (SMTP) »', 'Guarda primero la URL del sistema en «Configuración de correo (SMTP)»', 'Сначала сохраните адрес системы в разделе «Настройки почты (SMTP)»', 'Primeiro, salve o endereço do sistema em “Configurações de e-mail (SMTP)”', 'Speichern Sie zuerst die Systemadresse unter „E-Mail-Einstellungen (SMTP)“')
add('请先填写 LINE 的两个密钥', 'Enter both LINE credentials first', '先にLINEの認証情報を2つとも入力してください', 'Saisissez d’abord les deux clés LINE', 'Introduce primero las dos claves de LINE', 'Сначала введите оба ключа LINE', 'Informe primeiro as duas chaves do LINE', 'Zuerst beide LINE-Schlüssel eingeben')
add('设置已变更，请重试', 'Settings changed. Try again.', '設定が変更されました。もう一度お試しください。', 'Paramètres modifiés. Réessayez.', 'Los ajustes han cambiado. Inténtalo de nuevo.', 'Настройки изменились. Повторите попытку.', 'As configurações mudaram. Tente novamente.', 'Einstellungen geändert. Bitte erneut versuchen.')
add('无法连接 LINE，请检查密钥和网络', 'Cannot connect to LINE. Check the credentials and network.', 'LINEに接続できません。認証情報とネットワークを確認してください。', 'Connexion à LINE impossible. Vérifiez les clés et le réseau.', 'No se puede conectar con LINE. Revisa las claves y la red.', 'Нет связи с LINE. Проверьте ключи и сеть.', 'Não foi possível conectar ao LINE. Confira as chaves e a rede.', 'Keine Verbindung zu LINE. Schlüssel und Netzwerk prüfen.')
add('请先在个人设置中绑定 LINE', 'Link LINE in your personal settings first', '先に個人設定でLINEと連携してください', 'Associez d’abord LINE dans vos paramètres personnels', 'Primero vincula LINE en tus ajustes personales', 'Сначала привяжите LINE в личных настройках', 'Primeiro vincule o LINE nas configurações pessoais', 'Zuerst LINE in den persönlichen Einstellungen verknüpfen')
add('学校尚未开通 LINE 通知', 'The school has not enabled LINE notifications yet', '学校ではまだLINE通知を有効にしていません', 'L’école n’a pas encore activé les notifications LINE', 'La escuela aún no ha activado las notificaciones de LINE', 'Школа ещё не включила уведомления LINE', 'A escola ainda não ativou as notificações do LINE', 'Die Schule hat LINE-Benachrichtigungen noch nicht aktiviert')
add('LINE 暂停发送，请检查最近错误', 'LINE delivery paused. Check the latest error.', 'LINE送信を一時停止しています。直近のエラーを確認してください。', 'Envoi LINE suspendu. Consultez la dernière erreur.', 'Envío por LINE en pausa. Revisa el último error.', 'Отправка в LINE приостановлена. Проверьте последнюю ошибку.', 'Envio pelo LINE pausado. Confira o último erro.', 'LINE-Versand pausiert. Letzten Fehler prüfen.')
add('这是一条 LINE 测试通知', 'This is a LINE test notification.', 'LINEのテスト通知です。', 'Ceci est une notification de test LINE.', 'Esta es una notificación de prueba de LINE.', 'Это тестовое уведомление LINE.', 'Esta é uma notificação de teste do LINE.', 'Dies ist eine LINE-Testnachricht.')
add('测试发送失败，请检查密钥和本月额度', 'Test failed. Check the credentials and monthly quota.', 'テスト送信に失敗しました。認証情報と今月の送信枠を確認してください。', 'Échec du test. Vérifiez les clés et le quota mensuel.', 'Error en la prueba. Revisa las claves y el cupo mensual.', 'Тест не удался. Проверьте ключи и месячный лимит.', 'Falha no teste. Confira as chaves e o limite mensal.', 'Testversand fehlgeschlagen. Schlüssel und Monatslimit prüfen.')
add('课程变动与课前提醒', 'Class changes and reminders', '授業変更・授業前のリマインダー', 'Changements de cours et rappels', 'Cambios de clase y recordatorios', 'Изменения расписания и напоминания', 'Alterações de aula e lembretes', 'Unterrichtsänderungen und Erinnerungen')
add('通知公告', 'Announcements', 'お知らせ', 'Annonces', 'Anuncios', 'Объявления', 'Avisos', 'Ankündigungen')
add('学习与成绩', 'Learning and grades', '学習・成績', 'Apprentissage et notes', 'Aprendizaje y notas', 'Учёба и оценки', 'Aprendizagem e notas', 'Lernen und Noten')
add('学费', 'Tuition', '学費', 'Frais de scolarité', 'Matrícula', 'Плата за обучение', 'Mensalidades', 'Schulgebühren')
add('在留与打工', 'Residence and part-time work', '在留・アルバイト', 'Séjour et travail à temps partiel', 'Residencia y trabajo a tiempo parcial', 'Пребывание и подработка', 'Residência e trabalho parcial', 'Aufenthalt und Nebenjob')
add('面谈、文书、打印与申请', 'Meetings, documents, printing and applications', '面談・書類・印刷・申請', 'Entretiens, documents, impressions et demandes', 'Entrevistas, documentos, impresiones y solicitudes', 'Встречи, документы, печать и заявки', 'Entrevistas, documentos, impressões e solicitações', 'Gespräche, Dokumente, Druck und Anträge')
add('教职工待办', 'Staff tasks', '教職員の対応事項', 'Tâches du personnel', 'Tareas del personal', 'Задачи сотрудников', 'Tarefas da equipe', 'Aufgaben für Mitarbeitende')
add('有新消息，请登录查看', 'You have a new message. Sign in to read it.', '新着メッセージがあります。ログインしてご確認ください。', 'Vous avez un nouveau message. Connectez-vous pour le lire.', 'Tienes un mensaje nuevo. Inicia sesión para leerlo.', 'У вас новое сообщение. Войдите, чтобы прочитать его.', 'Você tem uma nova mensagem. Entre para ler.', 'Sie haben eine neue Nachricht. Bitte melden Sie sich an, um sie zu lesen.')
add('每小时最多生成 10 次绑定码', 'You can generate up to 10 linking codes per hour', '連携コードは1時間に10回まで発行できます', 'Vous pouvez générer jusqu’à 10 codes d’association par heure', 'Puedes generar hasta 10 códigos de vinculación por hora', 'Можно создать не более 10 кодов привязки в час', 'Você pode gerar até 10 códigos de vínculo por hora', 'Pro Stunde können höchstens 10 Verknüpfungscodes erstellt werden')
add('请在个人设置或学生端打开 LINE 通知，发送绑定码。', 'Open LINE notifications in your personal settings or student portal and send the linking code.', '個人設定または学生ポータルで「LINE通知」を開き、連携コードを送信してください。', 'Ouvrez les notifications LINE dans vos paramètres personnels ou sur le portail élève et envoyez le code d’association.', 'Abre las notificaciones de LINE en tus ajustes personales o en el portal del estudiante y envía el código de vinculación.', 'Откройте уведомления LINE в личных настройках или на портале студента и отправьте код привязки.', 'Abra as notificações do LINE nas configurações pessoais ou no portal do aluno e envie o código de vínculo.', 'Öffnen Sie die LINE-Benachrichtigungen in den persönlichen Einstellungen oder im Schülerportal und senden Sie den Verknüpfungscode.')
add('绑定码无效或已过期，请重新生成。', 'Invalid or expired linking code. Generate a new one.', '連携コードが無効か、有効期限が切れています。再発行してください。', 'Code d’association invalide ou expiré. Générez-en un autre.', 'Código de vinculación no válido o caducado. Genera otro.', 'Код привязки недействителен или истёк. Создайте новый.', 'Código de vínculo inválido ou expirado. Gere outro.', 'Verknüpfungscode ungültig oder abgelaufen. Bitte einen neuen erstellen.')
add('这个 LINE 已绑定其他账号，请先在原账号解绑', 'This LINE account is already linked to another account. Unlink it there first.', 'このLINEは別のアカウントと連携済みです。先に元のアカウントで連携を解除してください。', 'Ce compte LINE est déjà associé à un autre compte. Dissociez-le d’abord depuis ce dernier.', 'Esta cuenta de LINE ya está vinculada a otra cuenta. Desvincúlala allí primero.', 'Этот аккаунт LINE уже привязан к другой учётной записи. Сначала отвяжите его там.', 'Este LINE já está vinculado a outra conta. Desvincule-o primeiro na conta original.', 'Dieses LINE-Konto ist bereits mit einem anderen Konto verknüpft. Lösen Sie dort zuerst die Verknüpfung.')
add('绑定成功：{0}', 'Successfully linked: {0}', '連携しました：{0}', 'Compte associé : {0}', 'Cuenta vinculada: {0}', 'Аккаунт привязан: {0}', 'Conta vinculada: {0}', 'Erfolgreich verknüpft: {0}')
add('请同时指定起止日期', 'Enter both start and end dates', '開始日と終了日を両方指定してください', 'Indiquez les dates de début et de fin', 'Indica las fechas de inicio y fin', 'Укажите даты начала и окончания', 'Informe as datas inicial e final', 'Start- und Enddatum angeben')
add('请选择不超过 400 天的有效期间', 'Select a valid period of up to 400 days', '400日以内の有効な期間を指定してください', 'Sélectionnez une période valide de 400 jours maximum', 'Elige un período válido de hasta 400 días', 'Выберите корректный период не более 400 дней', 'Selecione um período válido de até 400 dias', 'Gültigen Zeitraum von höchstens 400 Tagen wählen')
add('需要校区或全部数据范围', 'Campus-wide or full data access is required', '校舎全体または全データの閲覧権限が必要です', 'Accès aux données de tout le campus ou de tous les campus requis', 'Se requiere acceso a los datos de todo el campus o a todos los datos', 'Нужен доступ к данным всего кампуса или ко всем данным', 'É necessário acesso aos dados de todo o campus ou a todos os dados', 'Zugriff auf alle Daten eines Standorts oder auf sämtliche Daten erforderlich')
add('班级不存在', 'Class not found', 'クラスが見つかりません', 'Classe introuvable', 'Clase no encontrada', 'Группа не найдена', 'Turma não encontrada', 'Klasse nicht gefunden')

add('只能开启该模板推荐的功能', 'You can only enable features recommended by this preset',
  'このテンプレートで推奨されている機能のみ有効にできます', 'Seules les fonctionnalités recommandées par ce modèle peuvent être activées',
  'Solo puedes activar las funciones recomendadas por esta plantilla', 'Можно включить только функции, рекомендованные в этом шаблоне',
  'Só é possível ativar os recursos recomendados por este modelo', 'Sie können nur die in dieser Vorlage empfohlenen Funktionen aktivieren')
add('启用打工时间管理需要先启用在留管理', 'Enable residence management before tracking part-time work hours',
  'アルバイト時間管理を有効にするには、先に在留管理を有効にしてください',
  'Activez la gestion du séjour avant le suivi des heures de travail à temps partiel',
  'Activa la gestión de residencia antes de controlar las horas de trabajo a tiempo parcial',
  'Чтобы учитывать часы подработки, сначала включите учёт статуса пребывания',
  'Ative a gestão de residência antes de controlar as horas de trabalho parcial',
  'Aktivieren Sie zuerst die Aufenthaltsverwaltung, um Nebenjobzeiten zu erfassen')
add('合并历史考试后教学配置不符合要求', 'The academic settings are invalid after merging existing exams',
  '既存の試験を統合した結果、教務設定が要件を満たしていません', 'Les paramètres pédagogiques sont invalides après la fusion des examens existants',
  'La configuración académica no es válida tras incorporar los exámenes existentes', 'После объединения с прежними экзаменами настройки обучения некорректны',
  'As configurações acadêmicas ficaram inválidas após a inclusão dos exames existentes', 'Nach dem Zusammenführen mit den bisherigen Prüfungen sind die Unterrichtseinstellungen ungültig')
add('合并历史选项后下拉选项不符合要求：{0}', 'Invalid dropdown options after merging existing entries: {0}',
  '既存の選択肢を統合した結果、プルダウンの選択肢が要件を満たしていません：{0}', 'Options de liste invalides après la fusion avec les options existantes : {0}',
  'Opciones de la lista desplegable no válidas tras incorporar las existentes: {0}', 'После объединения с прежними вариантами список содержит недопустимые значения: {0}',
  'Opções inválidas na lista suspensa após a inclusão das opções existentes: {0}', 'Ungültige Auswahlliste nach dem Zusammenführen mit den bisherigen Einträgen: {0}')
add('数据刚被其他人修改，请重试', 'This data was just changed by someone else. Please try again', '他の人がデータを変更しました。もう一度お試しください', 'Ces données viennent d’être modifiées par quelqu’un d’autre. Veuillez réessayer', 'Otra persona acaba de modificar estos datos. Inténtalo de nuevo', 'Эти данные только что изменил другой пользователь. Повторите попытку', 'Estes dados acabaram de ser alterados por outra pessoa. Tente novamente', 'Diese Daten wurden gerade von jemand anderem geändert. Bitte versuchen Sie es erneut')
add('考试不存在或已删除', 'The assessment does not exist or has been deleted', '試験が存在しないか、削除されています', 'L’évaluation n’existe pas ou a été supprimée', 'La evaluación no existe o se ha eliminado', 'Оценивание не существует или удалено', 'A avaliação não existe ou foi excluída', 'Die Prüfung existiert nicht oder wurde gelöscht')
add('该账号还管理其他校区，请由更高权限的管理员操作', 'This account also manages other campuses. Ask an administrator with broader access', 'このアカウントは他の校舎も管理しています。より上位の管理者に依頼してください', 'Ce compte gère aussi d’autres sites. Adressez-vous à un administrateur ayant des droits plus étendus', 'Esta cuenta también administra otros centros. Pídeselo a un administrador con más permisos', 'Эта учётная запись управляет и другими филиалами. Обратитесь к администратору с более широкими правами', 'Esta conta também gerencia outras unidades. Peça a um administrador com mais permissões', 'Dieses Konto verwaltet auch andere Standorte. Wenden Sie sich an einen Administrator mit weiter reichenden Rechten')
add('不能修改自己的审核范围', 'You cannot change your own review scope', '自分の審査範囲は変更できません', 'Vous ne pouvez pas modifier votre propre périmètre de validation', 'No puedes cambiar tu propio ámbito de revisión', 'Нельзя изменить собственную область проверки', 'Você não pode alterar o seu próprio escopo de revisão', 'Sie können Ihren eigenen Prüfbereich nicht ändern')
add('只能指定自己校区的员工', 'You can only select staff at campuses you manage', '自分が管理する校舎のスタッフのみ指定できます', 'Vous ne pouvez sélectionner que le personnel des sites que vous gérez', 'Solo puedes seleccionar personal de los centros que administras', 'Можно выбрать только сотрудников филиалов, которыми вы управляете', 'Você só pode selecionar funcionários das unidades que gerencia', 'Sie können nur Mitarbeitende der von Ihnen verwalteten Standorte auswählen')
add('指派给全体学员的测验，请选择校区', 'Select a campus for a quiz assigned to all students', '全学生に割り当てる小テストには校舎を選択してください', 'Sélectionnez un site pour un quiz attribué à tous les élèves', 'Selecciona un centro para un cuestionario asignado a todos los estudiantes', 'Выберите филиал для теста, назначенного всем студентам', 'Selecione uma unidade para um questionário atribuído a todos os alunos', 'Wählen Sie einen Standort für einen Test, der allen Schülern zugewiesen ist')
add('工号与演示账号重复，请更换工号', 'This staff ID is reserved for a demo account. Choose another ID.', 'デモ用アカウントと職員番号が重複しています。別の番号を入力してください。', 'Cet identifiant est réservé à un compte de démonstration. Choisissez-en un autre.', 'Este identificador está reservado para una cuenta de demostración. Elige otro.', 'Этот табельный номер занят демонстрационной учётной записью. Укажите другой.', 'Esta matrícula está reservada para uma conta de demonstração. Escolha outra.', 'Diese Personalnummer ist für ein Demokonto reserviert. Wählen Sie eine andere.')
add('数据库目标或表清单已变化，请重新测试连接并确认清空', 'The target database or table list has changed. Test the connection again and confirm clearing the database.', '接続先またはテーブル一覧が変更されました。接続を再テストし、削除を確認してください。', 'La base cible ou la liste des tables a changé. Testez à nouveau la connexion et confirmez la suppression des tables.', 'La base de datos de destino o la lista de tablas ha cambiado. Vuelve a probar la conexión y confirma el borrado.', 'Целевая база данных или список таблиц изменились. Повторно проверьте подключение и подтвердите очистку.', 'O banco de dados de destino ou a lista de tabelas mudou. Teste a conexão novamente e confirme a limpeza.', 'Die Zieldatenbank oder die Tabellenliste hat sich geändert. Testen Sie die Verbindung erneut und bestätigen Sie das Löschen.')
add('公告正文太长，请缩短后重试', 'The announcement is too long. Shorten the text and try again.', 'お知らせの本文が長すぎます。短くしてからもう一度お試しください。', 'Le texte de l’annonce est trop long. Raccourcissez-le et réessayez.', 'El texto del anuncio es demasiado largo. Acórtalo e inténtalo de nuevo.', 'Текст объявления слишком длинный. Сократите его и повторите попытку.', 'O texto do aviso é muito longo. Encurte-o e tente novamente.', 'Der Ankündigungstext ist zu lang. Kürzen Sie ihn und versuchen Sie es erneut.')
add('请先处理该学员的草稿或已提交的科目成绩', 'Please resolve this student\'s draft or submitted course grades first.', '先にこの学生の下書きまたは提出済みの科目成績を処理してください。', 'Traitez d’abord les notes de cours de cet élève encore en brouillon ou soumises pour validation.', 'Primero revisa las calificaciones del estudiante que están en borrador o pendientes de confirmación.', 'Сначала обработайте черновики оценок студента по дисциплинам и оценки, отправленные на утверждение.', 'Resolva primeiro as notas das disciplinas deste aluno que estão em rascunho ou aguardando confirmação.', 'Bearbeiten Sie zuerst die als Entwurf gespeicherten oder zur Bestätigung eingereichten Kursnoten dieser Person.')
add('请先办理退选或取消该学员的抽签申请、候补', 'First withdraw the student from the course or cancel their lottery application or waitlist entry.', '先にこの学生の履修登録、抽選申込、またはキャンセル待ちを取り消してください。', 'Annulez d’abord l’inscription au cours, la demande de tirage au sort ou l’inscription sur liste d’attente de cet élève.', 'Primero anula la inscripción del estudiante en la asignatura, el sorteo o la lista de espera.', 'Сначала отмените запись студента на курс, заявку на жеребьёвку или место в списке ожидания.', 'Primeiro cancele a matrícula do aluno na disciplina ou a inscrição no sorteio ou na lista de espera.', 'Melden Sie die Person zuerst vom Kurs, vom Losverfahren oder von der Warteliste ab.')
add('换老师或跨日调课前，请先确认清除教师签到和签退记录', 'Confirm removal of the teacher’s check-in and check-out records before changing teachers or days.', '担当講師や授業日を変更する前に、講師の出退勤記録の消去を確認してください。', 'Confirmez la suppression des pointages avant de changer de professeur ou de jour.', 'Confirma que deseas borrar los fichajes antes de cambiar de docente o de día.', 'Перед сменой преподавателя или даты подтвердите удаление отметок о приходе и уходе.', 'Confirme a exclusão dos registros de ponto antes de trocar o professor ou o dia.', 'Bestätigen Sie vor einem Wechsel der Lehrkraft oder des Tages das Löschen der Zeiterfassung.')
add('试听时间冲突：{0}', 'Trial lesson conflict: {0}', '体験授業の時間が重複しています：{0}', 'Conflit de cours d’essai : {0}', 'Conflicto de clases de prueba: {0}', 'Пробные занятия совпадают по времени: {0}', 'Conflito de horários de aulas experimentais: {0}', 'Überschneidung bei Probestunden: {0}')
add('输入内容不能超过 191 个字符', 'Enter no more than 191 characters.', '191文字以内で入力してください。', 'Saisissez 191 caractères au maximum.', 'Introduce un máximo de 191 caracteres.', 'Введите не более 191 символа.', 'Digite no máximo 191 caracteres.', 'Geben Sie höchstens 191 Zeichen ein.')
add('已有后续差额，不能改判这条记录', 'A later adjustment exists, so the decision on this record can no longer be changed.', '後続の差額調整があるため、この記録の審査結果は変更できません。', 'Un ajustement ultérieur existe. La décision concernant cette déclaration ne peut plus être modifiée.', 'Ya hay un ajuste posterior y no se puede cambiar la decisión sobre este registro.', 'По этой записи уже есть последующая корректировка, поэтому изменить решение нельзя.', 'Já existe um ajuste posterior, por isso não é possível alterar a decisão sobre este registro.', 'Da bereits eine spätere Korrektur vorliegt, kann die Entscheidung zu diesem Eintrag nicht mehr geändert werden.')
add('请先重新开放作业，再退回重交', 'Reopen the assignment before returning it for resubmission.', '再提出を求めるには、先に課題の受付を再開してください。', 'Rouvrez le devoir avant de le renvoyer pour correction.', 'Vuelve a abrir la tarea antes de pedir una nueva entrega.', 'Сначала откройте задание для сдачи, затем верните его на доработку.', 'Reabra a tarefa antes de devolvê-la para reenvio.', 'Öffnen Sie die Aufgabe erneut, bevor Sie sie zur Überarbeitung zurückgeben.')
add('有学员已标记为缺考，请先在成绩管理中核对', 'A student is marked absent. Check the attendance status in Grades first.', '欠席扱いの学生がいます。先に成績管理で確認してください。', 'Un élève est marqué absent. Vérifiez d’abord son statut dans la gestion des notes.', 'Hay estudiantes marcados como ausentes. Revisa primero su estado en Calificaciones.', 'Есть студенты с отметкой о неявке. Сначала проверьте их статус в разделе оценок.', 'Há alunos marcados como ausentes. Confira a situação deles na gestão de notas antes de continuar.', 'Mindestens eine Person ist als abwesend markiert. Prüfen Sie zuerst den Status in der Notenverwaltung.')
add('已有进级或毕业判定，不能删除学期或更换校区', 'A promotion or graduation review prevents deleting this term or changing its campus.', '進級・卒業判定があるため、学期の削除や校舎の変更はできません。', 'Une décision de passage ou de fin d’études empêche de supprimer cette période ou de changer de campus.', 'Hay una evaluación de promoción o graduación. No se puede eliminar el período ni cambiar su sede.', 'Есть решение о переводе или выпуске. Нельзя удалить семестр или изменить кампус.', 'Há uma avaliação de progressão ou conclusão. Não é possível excluir o período nem mudar de campus.', 'Wegen einer Versetzungs- oder Abschlussprüfung kann das Semester weder gelöscht noch einem anderen Standort zugeordnet werden.')
add('该科目已被设为必修科目，只能停用', 'This course is required and can only be deactivated.', '必修科目に指定されているため、無効化のみ可能です。', 'Cette matière obligatoire peut uniquement être désactivée.', 'Esta asignatura es obligatoria y solo se puede desactivar.', 'Обязательную дисциплину можно только отключить.', 'Esta disciplina é obrigatória e só pode ser desativada.', 'Dieses Pflichtfach kann nur deaktiviert werden.')
add('成绩须在 0 到 100 分之间', 'The score must be between 0 and 100.', '点数は 0～100 点の範囲で入力してください。', 'La note doit être comprise entre 0 et 100.', 'La puntuación debe estar entre 0 y 100.', 'Балл должен быть от 0 до 100.', 'A nota deve estar entre 0 e 100.', 'Die Punktzahl muss zwischen 0 und 100 liegen.')
add('采用各科平均时，各科满分必须一致', 'All subjects must have the same maximum score when using the average.', '各科目の平均を使う場合は、全科目の満点を同じにしてください。', 'Pour calculer la moyenne, toutes les matières doivent avoir le même barème.', 'Para calcular la media, todas las asignaturas deben tener la misma puntuación máxima.', 'Для расчёта среднего балла максимум по всем предметам должен быть одинаковым.', 'Para calcular a média, todas as disciplinas devem ter a mesma pontuação máxima.', 'Für den Durchschnitt muss die Höchstpunktzahl in allen Fächern gleich sein.')
add('已有成绩的考试不能更换校区', 'An exam with recorded results cannot be moved to another campus.', '成績が登録された試験は校舎を変更できません。', 'Impossible de changer de campus pour un examen dont les notes sont déjà saisies.', 'No se puede cambiar la sede de un examen con notas registradas.', 'Нельзя изменить кампус экзамена с внесёнными результатами.', 'Não é possível mudar o campus de uma prova com notas registradas.', 'Bei Prüfungen mit erfassten Ergebnissen kann der Standort nicht geändert werden.')
add('已有成绩的考试类型不能删除分科', 'Subjects cannot be removed from an exam type with recorded results.', '成績が登録された試験種別の科目は削除できません。', 'Impossible de supprimer des matières pour un type d’examen ayant déjà des résultats.', 'No se pueden eliminar asignaturas de un tipo de examen con resultados registrados.', 'Нельзя удалять предметы из типа экзамена с внесёнными результатами.', 'Não é possível excluir disciplinas de um tipo de prova com resultados registrados.', 'Bei Prüfungsarten mit erfassten Ergebnissen können keine Fächer gelöscht werden.')
add('考试次数上限不能低于已有记录', 'The attempt limit cannot be lower than the attempts already recorded.', '受験回数の上限は登録済みの回数以上にしてください。', 'La limite ne peut pas être inférieure au nombre de tentatives déjà enregistrées.', 'El límite de intentos no puede ser inferior a los intentos ya registrados.', 'Лимит попыток не может быть меньше числа уже зарегистрированных попыток.', 'O limite de tentativas não pode ser inferior às tentativas já registradas.', 'Die Höchstzahl der Versuche darf nicht unter der Zahl der erfassten Versuche liegen.')
add('材料已满五份，请先删除要替换的文件，再要求补正', 'This item already has five files. Delete the file to replace before requesting a correction.', 'すでに5件のファイルがあります。差し替えるファイルを削除してから、修正を依頼してください。', 'Cette pièce comporte déjà cinq fichiers. Supprimez celui à remplacer avant de demander une correction.', 'Ya hay cinco archivos. Elimina el que se va a sustituir antes de solicitar la corrección.', 'Уже загружено пять файлов. Прежде чем запросить исправление, удалите файл, который нужно заменить.', 'Já há cinco arquivos. Exclua o arquivo que será substituído antes de solicitar a correção.', 'Es liegen bereits fünf Dateien vor. Löschen Sie die zu ersetzende Datei, bevor Sie eine Korrektur anfordern.')
add('担当老师已失效，请联系教务重新分配后再提交', 'Your assigned teacher is unavailable. Ask the academic office to assign another teacher before submitting.', '担当教員が対応できません。教務に担当変更を依頼してから申請してください。', 'Votre enseignant référent n’est plus disponible. Demandez à la scolarité de vous en attribuer un autre avant l’envoi.', 'Tu tutor ya no está disponible. Pide a secretaría que te asigne otro antes de enviar la solicitud.', 'Куратор недоступен. Перед отправкой попросите учебный отдел назначить другого куратора.', 'Seu orientador não está disponível. Peça à secretaria que designe outro antes de enviar a solicitação.', 'Die zuständige Lehrkraft ist nicht verfügbar. Bitten Sie vor dem Absenden das Studienbüro um eine neue Zuweisung.')
add('证明书种类或语言无效，请核对后重试', 'Invalid certificate type or language. Check both and try again.', '証明書の種類または言語が無効です。確認してからやり直してください。', 'Le type ou la langue de l’attestation est incorrect. Vérifiez ces informations et réessayez.', 'El tipo de certificado o el idioma no es válido. Revisa ambos datos y vuelve a intentarlo.', 'Неверный тип или язык справки. Проверьте данные и повторите попытку.', 'O tipo ou o idioma do certificado é inválido. Confira os dados e tente novamente.', 'Art oder Sprache der Bescheinigung ist ungültig. Prüfen Sie die Angaben und versuchen Sie es erneut.')
add('该客户已有出愿记录，请先处理出愿记录再更换校区', 'This customer has existing applications. Please resolve them before changing campuses.', 'この顧客には出願記録があります。先に出願記録を処理してから校舎を変更してください。', 'Ce client a des dossiers de candidature. Veuillez les traiter avant de changer de campus.', 'Este cliente tiene solicitudes de admisión. Tramítalas antes de cambiar de campus.', 'У этого клиента есть заявления на поступление. Обработайте их перед сменой кампуса.', 'Este cliente tem solicitações de admissão. Resolva-as antes de mudar de campus.', 'Für diesen Kunden liegen Bewerbungen vor. Bitte bearbeiten Sie diese vor dem Campuswechsel.')
add('每场考试最多 30 个科目', 'An exam can have up to 30 subjects.', '1つの試験に登録できる科目は30科目までです。', 'Un examen peut comporter jusqu’à 30 matières.', 'Cada examen puede tener hasta 30 asignaturas.', 'В одном экзамене может быть не более 30 предметов.', 'Cada prova pode ter até 30 disciplinas.', 'Eine Prüfung kann höchstens 30 Fächer umfassen.')
add('未点名，按名单 {0} 人', 'Attendance not taken; using the roster count of {0}', '出欠未登録のため、名簿上の{0}人で計算', 'Appel non effectué : {0} élèves inscrits pris en compte', 'Sin pasar lista: se cuentan los {0} inscritos', 'Посещаемость не отмечена, по списку: {0}', 'Chamada não realizada: considerados os {0} alunos da lista', 'Anwesenheit nicht erfasst, laut Kursliste: {0}')
add('计算说明', 'Calculation details', '計算内訳', 'Détail du calcul', 'Detalle del cálculo', 'Расчёт оплаты', 'Detalhes do cálculo', 'Berechnungsdetails')
add('计薪 {0} 分钟', 'Paid time: {0} min', '給与計算の対象時間：{0}分', 'Durée rémunérée : {0} min', 'Tiempo remunerado: {0} min', 'Оплачиваемое время: {0} мин', 'Tempo remunerado: {0} min', 'Vergütete Zeit: {0} Min.')
add('实际出勤 {0} 人（出勤、迟到、早退）', 'Attendance: {0} (including late arrivals and early departures)', '出席者：{0}人（遅刻・早退を含む）', 'Présents : {0} (retards et départs anticipés inclus)', 'Asistentes: {0} (incluye llegadas tardías y salidas anticipadas)', 'Присутствовали: {0} (включая опоздавших и ушедших раньше)', 'Presentes: {0} (inclui atrasos e saídas antecipadas)', 'Anwesende: {0} (einschließlich verspätet erschienener und früher gegangener Personen)')
add('({0} 分钟 ÷ 60)', '({0} min ÷ 60)', '（{0}分 ÷ 60）', '({0} min ÷ 60)', '({0} min ÷ 60)', '({0} мин ÷ 60)', '({0} min ÷ 60)', '({0} Min. ÷ 60)')
add('订单已作废，不能登记到账', 'Payments cannot be recorded for a voided order', '無効になった注文には入金を登録できません', 'Impossible d’enregistrer un encaissement pour une commande annulée', 'No se puede registrar un cobro para un pedido anulado', 'Нельзя зарегистрировать поступление по аннулированному заказу', 'Não é possível registrar um recebimento para um pedido cancelado', 'Für einen stornierten Auftrag kann kein Zahlungseingang erfasst werden')
add('请先在「邮件（SMTP）设置」中填写系统访问地址', 'Save the System URL in Email (SMTP) settings first', '先に「メール（SMTP）設定」で「システムのアクセス URL」を保存してください', 'Enregistrez d’abord l’adresse du système dans « Paramètres e-mail (SMTP) »', 'Guarda primero la URL del sistema en «Configuración de correo (SMTP)»', 'Сначала сохраните адрес системы в разделе «Настройки почты (SMTP)»', 'Primeiro, salve o endereço do sistema em “Configurações de e-mail (SMTP)”', 'Speichern Sie zuerst die Systemadresse unter „E-Mail-Einstellungen (SMTP)“')
add('申报编号', 'Claim ID', '申請番号', 'N° de demande', 'N.º de solicitud', 'Номер заявки', 'Nº da solicitação', 'Antragsnummer')
add('课次编号', 'Session ID', '授業番号', 'N° de séance', 'N.º de sesión', 'Номер занятия', 'Nº da aula', 'Unterrichtsnummer')
add('上一次提交已经成功，请先核对原记录', 'Your previous submission succeeded. Please check the original record first.', '前回の送信は完了しています。先に登録済みの内容をご確認ください。', 'Votre envoi précédent a abouti. Vérifiez d’abord l’enregistrement initial.', 'El envío anterior se completó correctamente. Revisa primero el registro original.', 'Предыдущая отправка прошла успешно. Сначала проверьте исходную запись.', 'O envio anterior foi concluído com sucesso. Confira primeiro o registro original.', 'Die vorherige Übermittlung war erfolgreich. Bitte prüfen Sie zuerst den ursprünglichen Eintrag.')
add('在班期间重叠，请核对入班和离班日期', 'Class membership periods overlap. Check the joining and leaving dates.', '在籍期間が重複しています。クラスの在籍開始日と終了日を確認してください。', 'Les périodes d’inscription se chevauchent. Vérifiez les dates d’arrivée et de départ.', 'Los períodos de inscripción se solapan. Revisa las fechas de entrada y salida.', 'Периоды обучения в группе пересекаются. Проверьте даты зачисления и выбытия.', 'Os períodos na turma se sobrepõem. Confira as datas de entrada e saída.', 'Die Zeiträume der Klassenzugehörigkeit überschneiden sich. Bitte Eintritts- und Austrittsdatum prüfen.')
add('请先在班级名单中撤销预约转班，再修改在班期间', 'Cancel the scheduled transfer in the class roster before editing the membership period.', 'クラス名簿で転クラスの予約を取り消してから、在籍期間を変更してください。', 'Annulez le changement de classe prévu dans la liste des élèves avant de modifier la période d’inscription.', 'Cancela el cambio de clase programado en la lista de alumnos antes de modificar el período de inscripción.', 'Перед изменением периода обучения отмените запланированный перевод в списке группы.', 'Cancele a transferência agendada na lista da turma antes de editar o período de matrícula.', 'Bitte stornieren Sie den geplanten Klassenwechsel in der Klassenliste, bevor Sie den Zeitraum der Klassenzugehörigkeit ändern.')
add('点名核对中', 'Attendance is being verified', '出欠記録を確認中です', 'Vérification des présences en cours', 'Asistencia en proceso de verificación', 'Посещаемость уточняется', 'Frequência em verificação', 'Die Anwesenheit wird geprüft')
add('请补点名', 'Please complete the attendance records', '出欠記録の入力をお願いします', 'Veuillez compléter les présences', 'Complete los registros de asistencia', 'Заполните журнал посещаемости', 'Complete os registros de frequência', 'Bitte ergänzen Sie die Anwesenheitsliste')
add('低出席案件待核实', 'Low attendance requires verification', '低出席率の確認が必要です', 'Faible assiduité à vérifier', 'Baja asistencia pendiente de verificación', 'Необходимо проверить низкую посещаемость', 'Baixa frequência pendente de verificação', 'Niedrige Anwesenheitsquote prüfen')
add('漏点课次', 'Sessions with missing marks', '点呼漏れのある授業', 'Séances avec des présences non saisies', 'Clases con registros pendientes', 'Занятия с пропусками в журнале', 'Aulas com registros pendentes', 'Stunden mit fehlenden Einträgen')
add('补点后不再符合低出席条件，系统自动关闭', 'Automatically closed after corrections cleared the low attendance alert', '出欠の補記後、低出席率の条件から外れたため自動終了', 'Clôture automatique après correction : le taux de présence ne justifie plus d’alerte', 'Cierre automático tras corregir los registros: ya no se cumplen los criterios de baja asistencia', 'Закрыто автоматически: после уточнения данных посещаемость больше не требует предупреждения', 'Encerrado automaticamente após a correção: a frequência não atende mais aos critérios de alerta', 'Automatisch geschlossen: Nach der Korrektur ist keine Anwesenheitswarnung mehr erforderlich')
add('填写说明', 'Instructions', '記入方法', 'Instructions', 'Instrucciones', 'Инструкция', 'Instruções', 'Anleitung')
add('示例', 'Example', '記入例', 'Exemple', 'Ejemplo', 'Пример', 'Exemplo', 'Beispiel')
add('请替换第一张表中的示例行。学号、姓名、入学日期必填，最多 500 人。', 'Replace the example on the first sheet. Student ID, name and enrollment date are required. Up to 500 students.', '最初のシートの記入例を上書きしてください。学生番号・氏名・入学日は必須です。上限500名。', 'Remplacez l’exemple de la première feuille. Matricule, nom et date d’inscription obligatoires. Maximum 500 élèves.', 'Sustituye el ejemplo de la primera hoja. Matrícula, nombre y fecha de ingreso obligatorios. Hasta 500 alumnos.', 'Замените пример на первом листе. Номер, имя и дата зачисления обязательны. До 500 студентов.', 'Substitua o exemplo na primeira planilha. Matrícula, nome e data de ingresso são obrigatórios. Até 500 alunos.', 'Beispiel in Blatt 1 ersetzen. Schülernummer, Name und Eintrittsdatum sind Pflicht. Maximal 500 Schüler.')
add('工号或唯一姓名', 'Staff ID or unique name', '職員番号または重複しない氏名', 'Matricule ou nom unique', 'Código de empleado o nombre único', 'Табельный номер или уникальное имя', 'Matrícula funcional ou nome único', 'Personalnummer oder eindeutiger Name')
add('工号（可空）', 'Staff ID (optional)', '職員番号（任意）', 'Matricule (facultatif)', 'Código de empleado (opcional)', 'Табельный номер (необязательно)', 'Matrícula funcional (opcional)', 'Personalnummer (optional)')
add('学号,姓名,フリガナ或英文名,性别,生日,国籍,电话,邮箱,微信,入学日期,班级,入班日期,担当老师,销售顾问,在留资格,在留期限,备注', 'Student ID,Name,Kana or English name,Gender,Date of birth,Nationality,Phone,Email,WeChat,Enrollment date,Classes,Class entry date,Assigned teacher,Sales adviser,Residence status,Residence expiry,Notes', '学生番号,氏名,フリガナまたは英字氏名,性別,生年月日,国籍,電話番号,メールアドレス,WeChat,入学日,クラス,クラス参加日,担当教員,営業担当者,在留資格,在留期限,備考', 'Matricule,Nom,Nom en kana ou en anglais,Sexe,Date de naissance,Nationalité,Téléphone,E-mail,WeChat,Date d’inscription,Classes,Date d’entrée en classe,Enseignant référent,Conseiller commercial,Statut de séjour,Expiration du séjour,Notes', 'Matrícula,Nombre,Nombre en kana o inglés,Sexo,Fecha de nacimiento,Nacionalidad,Teléfono,Correo electrónico,WeChat,Fecha de ingreso,Clases,Fecha de entrada en clase,Docente responsable,Asesor comercial,Estatus de residencia,Vencimiento de residencia,Notas', 'Номер студента,Имя,Имя каной или по-английски,Пол,Дата рождения,Гражданство,Телефон,Электронная почта,WeChat,Дата зачисления,Группы,Дата вступления в группу,Куратор,Консультант,Статус пребывания,Срок пребывания,Примечания', 'Matrícula,Nome,Nome em kana ou inglês,Sexo,Data de nascimento,Nacionalidade,Telefone,E-mail,WeChat,Data de ingresso,Turmas,Data de entrada na turma,Professor responsável,Consultor comercial,Status de residência,Vencimento da residência,Observações', 'Schülernummer,Name,Name in Kana oder auf Englisch,Geschlecht,Geburtsdatum,Staatsangehörigkeit,Telefon,E-Mail,WeChat,Eintrittsdatum,Klassen,Klassenbeitritt,Zuständige Lehrkraft,Vertriebsberatung,Aufenthaltsstatus,Ablaufdatum des Aufenthaltstitels,Anmerkungen')
add('只能确认已结束的月份', 'Only completed months can be confirmed', '終了した月のみ確定できます', 'Seuls les mois terminés peuvent être validés', 'Solo se pueden confirmar meses finalizados', 'Можно подтвердить только завершившийся месяц', 'Só é possível confirmar meses encerrados', 'Nur abgeschlossene Monate können bestätigt werden')
add('当月没有应出席的学生', 'No students were expected to attend this month', 'この月に出席対象の学生はいません', 'Aucun élève n’était attendu ce mois-ci', 'Ningún estudiante debía asistir este mes', 'В этом месяце нет учащихся, которые должны были посещать занятия', 'Nenhum aluno tinha presença prevista neste mês', 'In diesem Monat war für niemanden eine Teilnahme vorgesehen')
add('{0}：本次入班日为 {1}，不能提前离班或删除已有点名的期间，请在学员档案更正在班期间', '{0} joined on {1}. You cannot set an earlier leaving date or remove a period with attendance records. Correct the dates in the student profile.', '{0}の今回の在籍開始日は{1}です。開始日より前にクラスを離れることはできません。また、出欠記録のある期間は削除できません。学生情報で在籍期間を修正してください。', '{0} a rejoint la classe le {1}. Impossible de fixer une date de départ antérieure ou de supprimer une période comportant des relevés de présence. Corrigez les dates dans la fiche de l’élève.', '{0} se incorporó el {1}. No se puede indicar una fecha de salida anterior ni eliminar un período con registros de asistencia. Corrija las fechas en la ficha del estudiante.', '{0} в группе с {1}. Нельзя указать более раннюю дату выхода или удалить период с отметками посещаемости. Исправьте даты в карточке студента.', '{0} entrou na turma em {1}. Não é possível informar uma saída anterior nem excluir um período com registros de frequência. Corrija as datas na ficha do aluno.', '{0} ist seit dem {1} in der Klasse. Ein früherer Austritt oder das Löschen eines Zeitraums mit Anwesenheitseinträgen ist nicht möglich. Bitte korrigieren Sie die Daten im Schülerprofil.')
add('该班有 {0} 人预约入班，最早为 {1}，请先处理预约', 'Students scheduled to join this class: {0}. The earliest start date is {1}. Please resolve these scheduled entries first.', 'このクラスには{0}人が参加予定です。最も早い開始日は{1}です。先に参加予定を確認し、変更または取り消してください。', 'Arrivées prévues dans cette classe : {0}. La première est prévue le {1}. Traitez ces inscriptions avant de continuer.', 'Incorporaciones previstas en esta clase: {0}. La primera está prevista para el {1}. Gestione estas incorporaciones antes de continuar.', 'Запланировано зачислений в группу: {0}. Ближайшая дата — {1}. Сначала обработайте эти зачисления.', 'Entradas agendadas nesta turma: {0}. A primeira está prevista para {1}. Resolva esses agendamentos antes de continuar.', 'Geplante Eintritte in diese Klasse: {0}. Der erste ist für den {1} vorgesehen. Bitte bearbeiten Sie zunächst diese Eintritte.')
add('有 {0} 人在班期间或预约重叠，请在学员档案核对：{1}', 'Students with overlapping enrollment periods or scheduled entries: {0}. Check their profiles: {1}', '在籍期間またはクラスへの参加予定が重複している学生が{0}人います。学生情報で確認してください：{1}', 'Élèves dont les périodes d’inscription ou les arrivées prévues se chevauchent : {0}. Vérifiez leurs fiches : {1}', 'Estudiantes con períodos de matrícula o incorporaciones previstas que se solapan: {0}. Revise sus fichas: {1}', 'Число студентов с пересечением периодов обучения или запланированных зачислений: {0}. Проверьте их карточки: {1}', 'Alunos com períodos de matrícula ou entradas agendadas que se sobrepõem: {0}. Confira as fichas: {1}', 'Personen mit überschneidenden Klassenzeiten oder geplanten Eintritten: {0}. Bitte prüfen Sie die Schülerprofile: {1}')
add('出席率已达标，未发送保护者通知', 'Attendance now meets the threshold. No guardian alert was sent.', '出席率が基準に達したため、保護者への通知は送信しませんでした。', 'Le seuil de présence est atteint. Aucune alerte n’a été envoyée au responsable légal.', 'La asistencia ya alcanza el mínimo. No se ha enviado el aviso al tutor.', 'Посещаемость достигла нормы. Уведомление представителю не отправлено.', 'A frequência atingiu o mínimo. O alerta não foi enviado ao responsável.', 'Die Mindestanwesenheit wurde erreicht. Die Erziehungsberechtigten wurden nicht benachrichtigt.')
add('判断期内有月份没有出席率，未发送保护者通知', 'An attendance rate is missing for at least one month in the review period. No guardian alert was sent.', '判定期間に出席率を算出できない月があるため、保護者への通知は送信しませんでした。', 'Le taux de présence manque pour au moins un mois de la période examinée. Aucune alerte n’a été envoyée au responsable légal.', 'Falta el porcentaje de asistencia de algún mes del período evaluado. No se ha enviado el aviso al tutor.', 'За один или несколько месяцев проверяемого периода нет данных о посещаемости. Уведомление представителю не отправлено.', 'Falta a taxa de frequência de pelo menos um mês do período avaliado. O alerta não foi enviado ao responsável.', 'Für mindestens einen Monat des Prüfzeitraums fehlt die Anwesenheitsquote. Die Erziehungsberechtigten wurden nicht benachrichtigt.')
add('第 {0} 行的学号已被使用', 'The student ID on row {0} is already in use.', '{0}行目の学生番号は既に使用されています。', 'Le matricule de la ligne {0} est déjà utilisé.', 'La matrícula de la fila {0} ya está en uso.', 'Номер студента в строке {0} уже используется.', 'A matrícula da linha {0} já está em uso.', 'Die Schülernummer in Zeile {0} ist bereits vergeben.')
add('该学员已离校，不能新增离校日起的点名记录', 'This student has left the school. You cannot add attendance records on or after their departure date.', 'この学生はすでに離籍しています。離籍日以降の出欠記録は新規登録できません。', 'Cet élève a quitté l’établissement. Impossible d’ajouter des relevés de présence à partir de la date de départ.', 'Este estudiante ha dejado el centro. No se pueden añadir registros de asistencia a partir de su fecha de baja.', 'Студент выбыл. Нельзя добавлять отметки посещаемости за день выбытия и последующие дни.', 'Este aluno saiu da escola. Não é possível adicionar registros de frequência a partir da data de saída.', 'Diese Person hat die Schule verlassen. Ab dem Austrittsdatum können keine neuen Anwesenheitseinträge erfasst werden.')
add('请先在「{0}」撤销该学员于 {1} 生效的班级预约', 'In “{0}”, first cancel this student’s roster change scheduled for {1}.', '先に「{0}」で、この学生の{1}付のクラス変更予約を取り消してください。', 'Dans « {0} », annulez d’abord la modification de la liste de classe prévue le {1} pour cet élève.', 'En «{0}», cancela primero el cambio de lista previsto para este estudiante el {1}.', 'Сначала отмените в группе «{0}» изменение состава группы для этого студента, запланированное на {1}.', 'Em “{0}”, cancele primeiro a alteração na lista da turma agendada para este aluno em {1}.', 'Stornieren Sie zuerst in „{0}“ die für den {1} geplante Änderung des Klasseneintrags dieser Person.')
add('请先联系其他校区撤销该学员于 {0} 生效的班级预约', 'Contact the other campus first to cancel this student’s roster change scheduled for {0}.', '他校舎に連絡し、先にこの学生の{0}付のクラス変更予約を取り消してもらってください。', 'Contactez d’abord l’autre site pour annuler la modification de la liste de classe prévue le {0} pour cet élève.', 'Contacta primero con el otro centro para cancelar el cambio de lista previsto para este estudiante el {0}.', 'Сначала свяжитесь с другим филиалом и попросите отменить изменение состава группы для этого студента на {0}.', 'Entre em contato com a outra unidade para cancelar primeiro a alteração na lista da turma agendada para este aluno em {0}.', 'Bitten Sie zuerst den anderen Standort, die für den {0} geplante Änderung des Klasseneintrags dieser Person zu stornieren.')
add('该班有 {0} 人预约转出，最早为 {1}，请先处理预约', 'Students scheduled to transfer out of this class: {0}. The earliest transfer is on {1}. Please resolve these transfers first.', 'このクラスから他のクラスへ移る予定の学生が{0}人います。最も早い転出日は{1}です。先に予約を処理してください。', 'Transferts prévus vers d’autres classes : {0}. Le premier est prévu le {1}. Traitez d’abord ces transferts.', 'Estudiantes con traslado previsto a otra clase: {0}. El primer traslado es el {1}. Gestiona primero estos traslados.', 'Переход в другие группы запланирован у {0} учащихся. Ближайшая дата — {1}. Сначала обработайте эти переводы.', 'Alunos com transferência agendada para outra turma: {0}. A primeira transferência será em {1}. Resolva essas transferências primeiro.', 'Geplante Wechsel aus dieser Klasse: {0}. Der erste Wechsel ist für den {1} vorgesehen. Bearbeiten Sie zuerst diese Wechsel.')
add('{0}：名单已变化，请刷新后重试', '{0}: The roster has changed. Refresh and try again.', '{0}：名簿が変更されました。画面を更新してからもう一度お試しください。', '{0} : la liste a changé. Actualisez la page et réessayez.', '{0}: La lista ha cambiado. Actualiza la página e inténtalo de nuevo.', '{0}: состав группы изменился. Обновите страницу и повторите попытку.', '{0}: a lista da turma mudou. Atualize a página e tente novamente.', '{0}: Die Klassenliste hat sich geändert. Aktualisieren Sie die Seite und versuchen Sie es erneut.')
