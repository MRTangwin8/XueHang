[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · [Español](README.es.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

# XueHang · Plataforma de gestión educativa

Importe la lista de Excel sin cambiar los números de estudiante. Los docentes pasan lista desde el móvil y, a fin de mes, la secretaría solo revisa los registros pendientes y los casos especiales. Si un estudiante pasa al grupo B en junio, el informe de mayo ya confirmado sigue mostrando su asistencia a cada clase del grupo A.

XueHang v1.8.0 combina un CRM de admisiones con un sistema de gestión académica para escuelas de japonés, academias de preparación para el acceso a estudios superiores, universidades y centros de formación profesional. Desde la primera consulta hasta el pago, pasando por la matrícula y las clases, asesores, personal académico y docentes trabajan con la misma ficha del estudiante.

**Código abierto, alojado por el centro** · **Interfaz en 8 idiomas** · **Para móvil y ordenador**

El centro no paga licencias por el uso interno del programa. Se encarga del servidor y del mantenimiento habitual. Los datos se guardan en el entorno que el centro haya configurado. Si instala los datos de demostración, puede consultar horarios y documentos de cobro desde el primer acceso. Para empezar a trabajar con sus propios datos, puede importar por lotes las [listas de estudiantes que ya tiene](docs/快速上手.en.md#existing-student-rosters) desde Excel. Los nombres de personas y grupos que aparecen en las capturas proceden de los datos de demostración en chino.

[Probar XueHang](#probar-xuehang) · [Guía de inicio por perfil (en inglés)](docs/快速上手.en.md)

![El Centro de información reúne pedidos vencidos, alertas de estudiantes, notas pendientes de validación y solicitudes de pago de docentes](docs/screenshots/en/start-office.png)

## Situaciones habituales en el centro

**«Ya lo hablamos la semana pasada». El asesor sigue buscando en WeChat y Excel.** En «Mis clientes», haga clic en el nombre para consultar el historial de contactos y la fecha de la próxima llamada. Si la persona decide matricularse, pulse «Matricular estudiante». El formulario se abrirá con los datos que ya constan en la ficha.

**Hay que cambiar de aula la clase del próximo miércoles.** En «Semana», abra la clase y pulse «Modificar sesión». Si se repite, elija «Solo esta sesión» y cambie el aula. Si el centro ha activado «Avisos de cambios de horario», marque «Avisar a estudiantes y docentes» antes de guardar. Las personas afectadas recibirán un aviso en XueHang.

![Horario semanal de clases grupales e individuales por franjas horarias, con filtros por docente, grupo y aula](docs/screenshots/en/start-week.png)

**Un estudiante trabaja en dos tiendas. En ninguna supera el límite de horas por separado.** En «Horas de trabajo a tiempo parcial», compruebe el permiso 資格外活動許可, que permite a los estudiantes extranjeros trabajar dentro de los límites establecidos, y consulte la suma de las horas declaradas en todos los empleos. Para quienes residen en Japón con el estatus de estudiante (留学), el sistema comprueba por defecto si durante el período lectivo se superan las 28 horas en cualquier intervalo de 7 días consecutivos. Si registra en «Vacaciones largas» los períodos de descanso prolongado previstos en el reglamento del centro, también se comprueban las horas diarias durante esos períodos.

**Se acerca la fecha de entrega y aún no está claro a quién le falta cada documento.** Antes de solicitar el certificado de elegibilidad para residir en Japón (COE), abra «Solicitantes» y filtre las solicitudes de admisión (出願) por período de ingreso. Los documentos con estado «Sin enviar» se distinguen de los que figuran como «Requiere corrección». Pulse un nombre para revisarlos uno a uno. El centro debe presentar los expedientes ante las autoridades de inmigración y después registrar el avance en XueHang. El sistema no realiza el trámite.

**A fin de mes toca volver a contar las horas de cada docente.** Con «Crear solicitudes de pago automáticamente después de clase», al confirmar una sesión se genera la solicitud del docente según las reglas de remuneración. Si ya la presentó manualmente, no se duplica. Si cambian las horas aprobadas, la diferencia se envía a revisión por separado.

## Un día de trabajo según el perfil

Despliegue su perfil para ver las pantallas de demostración. Para seguir los pasos, consulte la [guía de inicio (en inglés)](docs/快速上手.en.md).

<details>
<summary>Asesor comercial · ¿A quién llamar primero? ¿A quién ofrecer una clase de prueba?</summary>

En «Clientes → Panel de admisiones», empiece por los contactos pendientes cuya fecha aparece en rojo.<br>
Si un estudiante aún no se ha decidido, pulse «Reservar clase de prueba». Después de la clase de prueba, pulse «Registrar resultado de la clase».<br>
Una vez formalizada la matrícula, podrá acceder al expediente del estudiante desde la ficha del cliente.

![Panel de admisiones con la fase del proceso, el asesor, el próximo contacto y las opciones para la clase de prueba](docs/screenshots/en/start-pipeline.png)

</details>

<details>
<summary>Gestión académica · Incorporar al alumnado nuevo y preparar el horario de la semana próxima</summary>

En «Gestión de clases grupales», pulse «Estudiante» y compruebe que los nuevos estudiantes figuran en la lista.<br>
En «Horario», seleccione «Por aula». Compare la capacidad y la disponibilidad de las aulas y pulse en una franja libre para programar la clase.<br>
Tras un cambio de última hora, vuelva a «Semana» para comprobar la hora y el aula.

![Franjas libres y ocupadas de cada aula en un día, con la capacidad a la izquierda](docs/screenshots/en/start-rooms.png)

</details>

<details>
<summary>Docente · Consultar la clase en el móvil antes de entrar en el aula</summary>

En «Mis clases de hoy», pulse «Ver clase». Si es una clase grupal, puede pasar lista desde ahí.<br>
Al terminar, complete el registro de la sesión y, si tiene permiso, pulse «Confirmar clase impartida».<br>
Para seguir corrigiendo, vuelva a la página de inicio y abra «Tareas por calificar».

<img src="docs/screenshots/en/start-teacher.png" alt="Inicio del docente en el móvil: próxima clase, número de estudiantes a los que ya se ha pasado lista y tareas por calificar" width="300">

</details>

<details>
<summary>Finanzas · ¿A qué cuota corresponde esta transferencia?</summary>

En «Documentos de cobro de tasas académicas → Registro de documentos», busque el aviso de pago (請求書) que el centro envió al estudiante.<br>
En el ejemplo, la segunda cuota es de 9 000 CNY. Al pulsar «Registrar pago», se rellena el importe pendiente de esa cuota. El pago cubre primero las cuotas anteriores pendientes, por orden de vencimiento.<br>
Contraste los datos con el extracto bancario y pulse «Registrar el pago y emitir recibo». Compruebe a nombre de quién se emite y pulse «Confirmar emisión». Solo entonces se genera el recibo (領収書), que acredita el pago.

![El registro incluye un aviso de pago de 9 000 CNY para la segunda cuota y documentos en yenes](docs/screenshots/en/start-ledger.png)

</details>

<details>
<summary>Admisiones y residencia · Reclamar documentos y vigilar los vencimientos</summary>

En «Proceso de admisión», seleccione el período de ingreso y active «Solo pendientes» para identificar a quién contactar.<br>
Si un documento no cumple los requisitos, indique qué hay que corregir. El solicitante podrá volver a enviarlo mediante el enlace de entrega.<br>
Tras la matrícula, consulte en «Estatus y vencimientos de residencia» el estatus de residencia en Japón, su fecha de vencimiento y el porcentaje de asistencia.

![Lista de solicitantes con el estado de la documentación, el siguiente paso, el próximo plazo y la persona responsable](docs/screenshots/en/start-intake.png)

</details>

<details>
<summary>Gestión académica universitaria · Si ya no quedan plazas, ¿qué puesto ocupa el estudiante en la lista de espera?</summary>

Abra «Gestión de matrículas» y consulte «Matrículas / plazas» y el número de personas en espera.<br>
Busque al estudiante en «Lista de matrículas» y compruebe los cambios en «Historial de matrículas».<br>
Al final del semestre, el estudiante solo verá las notas de cada asignatura en «Mis calificaciones» cuando se hayan confirmado.

![Las dos plazas de presentación de proyectos de investigación están cubiertas y hay una persona en espera](docs/screenshots/en/start-registration.png)

</details>

<details>
<summary>Dirección · ¿Qué asuntos hay que verificar hoy con los responsables?</summary>

En el «Centro de información», pulse «Pedidos vencidos» para ver los pagos que aún no se han recibido.<br>
Después de consultar «Orientación sobre el estatus de residencia», revise las alertas pendientes en «Horas de trabajo a tiempo parcial».<br>
En la imagen, un estudiante ha declarado 30 horas en 7 días consecutivos. Puede pedir al docente responsable que compruebe los turnos.

![Estado del permiso, máximo de horas en siete días consecutivos y alertas pendientes](docs/screenshots/en/start-hours.png)

</details>

<details>
<summary>Secretaría｜¿Ya se puede entregar a dirección la asistencia de este mes?</summary>

Arriba se indica en cuántas clases falta registrar la asistencia. Complétalas primero.<br>
Los estudiantes con menor asistencia aparecen al principio; al abrir una fila se ve cada clase.<br>
Una vez confirmado el mes, los registros posteriores y los cambios de grupo ya no alteran las cifras. Para corregirlas, indica el motivo y crea una nueva versión.

![Confirmación mensual con 122 estudiantes, 4 clases sin asistencia completa y los porcentajes más bajos primero (interfaz en inglés)](docs/screenshots/en/attendance-month.png)

</details>

<details>
<summary>Estudiante · ¿A qué aula voy y qué tengo que entregar después de clase?</summary>

En la pantalla de inicio del móvil, consulte el aula, el docente y la hora de la próxima clase.<br>
Cuando el docente abra el registro de asistencia, introduzca el código de la clase o escanee el código QR. La hora de registro aparecerá en la pantalla de inicio.<br>
Pulse «Tareas» en la parte inferior para entregar un archivo. Vuelva a esa sección para ver la corrección.

<img src="docs/screenshots/en/start-student.png" alt="Inicio del estudiante: clases de hoy, tareas próximas a vencer y asuntos pendientes" width="300">

</details>

<details>
<summary>Padres y tutores legales · Seguir la evolución del estudiante sin usar su cuenta</summary>

Abra el enlace que el centro le envió por correo electrónico. Es de solo lectura y tiene una vigencia limitada.<br>
Según los datos compartidos, podrá consultar el porcentaje mensual de asistencia, las notas publicadas y el resumen del informe de aprendizaje.<br>
La captura muestra los ajustes del estudiante. Si se deja de compartir la asistencia o las notas de los exámenes, también se oculta el informe completo.

<img src="docs/screenshots/en/start-sharing.png" alt="Ajustes de privacidad del estudiante para compartir con sus tutores la asistencia, las notas de los exámenes, el informe de aprendizaje y los datos de residencia" width="300">

</details>

## Qué plantilla elegir para cada centro

Durante la instalación, elija una de las 10 plantillas y revise las «Funciones recomendadas» según las necesidades del centro. Después podrá consultar los tipos de examen, las plantillas de calificaciones y los campos de las fichas en «Configuración del sistema → Ajustes de calificaciones y fichas».

| Centro | Plantilla | Por dónde empezar |
|---|---|---|
| Escuela de japonés | Escuela de japonés | Solicitudes de admisión, residencia, horas de trabajo a tiempo parcial y documentos de cobro, revisión de registros de asistencia pendientes, confirmación y corrección de informes mensuales |
| Academia de preparación para el acceso a estudios superiores | Academia de preparación para Japón | Simulacros del EJU, preferencias de centro, textos de candidatura, entrevistas y horas VIP |
| Universidad o centro de formación profesional | Universidad / escuela de formación profesional | Gestión por semestres, residencia y documentos de cobro |

Otras plantillas: Centro de refuerzo escolar (Japón), Centro de refuerzo escolar (China), Academia de idiomas, Estudios en Europa y Norteamérica, Escuela de arte y música, Formación y certificación profesional y Centro de formación general (simplificado).

Por defecto están desactivados el proceso de admisión, la gestión de residencia, el control de horas de trabajo, la gestión académica por semestres, los avisos de pago y recibos y el boletín para tutores. **El asistente de instalación marca las funciones recomendadas por la plantilla.** Puede desmarcarlas. Los datos de demostración activan las seis. Para cambiar la selección más adelante, vaya a «Configuración del sistema → Reglas de negocio». Para controlar las horas de trabajo, active primero la gestión de residencia. Las plantillas se administran en «Ajustes de calificaciones y fichas → Plantillas por sector».

## Probar XueHang

Pida a la persona encargada del despliegue que prepare Git, Docker y Docker Compose y que inicie Docker. Ejecute estos comandos en una terminal Bash (en Windows puede usar Git Bash):

```bash
git clone https://github.com/MRTangwin8/XueHang.git
cd XueHang
./deploy.sh
```

1. Anote el código de instalación que aparece en la terminal. En el mismo ordenador, abra `http://localhost:8080`. Si olvida el código, ejecute `./deploy.sh token`.
2. Introduzca el código y, cuando se hayan superado las comprobaciones del entorno, pulse «Aceptar». Para la prueba, elija SQLite y pulse «Probar conexión». Cuando se establezca la conexión, pulse «Siguiente». Si ya hay tablas, cambie a una base de datos vacía. Vaciar las tablas eliminaría los datos existentes.
3. Complete «Sitio y campus», elija la plantilla y revise las «Funciones recomendadas». En el paso siguiente, cree la cuenta de administrador, marque «Importar datos de demostración» y pulse «Iniciar instalación». La base de demostración usa 4 campus predefinidos en lugar del campus introducido y ya incluye 10 docentes y 20 estudiantes.
4. Inicie sesión con la cuenta de administrador que acaba de crear. Pulse «Ver horario» para consultar una clase grupal. Abra «Gestión de estudiantes → Pedidos y pagos → Documentos de cobro de tasas académicas → Registro de documentos» y busque el número de estudiante `S2026016` para localizar el aviso de pago de 9 000 CNY de la segunda cuota.

**Probar otro perfil.** El asistente sustituye la cuenta de demostración `admin` por la cuenta de administrador que ha creado. Las demás cuentas de demostración siguen activas y, por defecto, reciben contraseñas aleatorias. La opción «Mantener las contraseñas públicas de demostración», reservada a sitios públicos de demostración, está desmarcada por defecto. Si la marca, las cuentas de solo lectura también podrán probar la programación de clases y se activará la renovación semanal automática de las clases grupales.

| Acceso | Cuentas de demostración | Cómo obtener la contraseña |
|---|---|---|
| Inicio del personal | Gestión académica (教务) `jw01` a `jw02`, asesores (市场销售) `sales01` a `sales02` | En el ordenador, vaya a «Configuración del sistema → Cuentas y roles → Cuentas de empleados». Pulse «Más → Restablecer contraseña» y defina una nueva. |
| Inicio del personal | Docentes (教师) `t01` a `t10`, secretaría (事务) `sw01`, administrador de solo lectura (只读管理员) `demo` | Siga los mismos pasos. |
| Portal del estudiante `/portal` | `S2026001` a `S2026020` | En la ficha del estudiante, pulse «Más → Restablecer contraseña del portal» y guarde la contraseña generada. |

Por defecto, solo se puede acceder desde el equipo local. Si no se abre la página de inicio, pida al responsable del despliegue que consulte los registros de arranque con `./deploy.sh logs`. Para probar el sistema desde un móvil, configure un proxy inverso y HTTPS según la [guía de despliegue (en chino)](docs/部署指南.md). Para producción, haga una instalación aparte con una base de datos vacía, sin marcar la opción de importar datos de demostración, y siga la [lista de comprobación del primer día (en inglés)](docs/快速上手.en.md#first-day-checklist).

## Funciones

| Área | Qué puede hacer en XueHang |
|---|---|
| Captación y matrícula | Detectar duplicados, programar contactos y clases de prueba, reasignar clientes, gestionar paquetes, cuotas y renovaciones |
| Organización y docencia | Gestionar clases grupales y reservas VIP, detectar conflictos de horario, pasar lista, asignar tareas y organizar pruebas y clases de recuperación |
| Orientación y admisiones | Registrar preferencias, corregir textos de candidatura, concertar entrevistas, pedir correcciones de documentos y seguir el trámite del COE |
| Expedientes y créditos | Gestionar matrículas en asignaturas, listas de espera y sorteos, emitir expedientes de notas y certificados y comprobar los requisitos de graduación |
| Finanzas y personal | Registrar cobros y reembolsos, emitir documentos de cobro, definir reglas de remuneración y revisar solicitudes de pago |
| Comunicación con las familias | Enviar avisos internos y recordatorios por correo, preparar informes de aprendizaje y boletines para tutores |

La interfaz está disponible en chino simplificado, japonés, inglés, francés, español, ruso, portugués de Brasil y alemán. El texto de los avisos redactados por el centro no se traduce automáticamente.

## Datos y seguridad

El centro aloja el sistema. Los datos se guardan en la base que configura el centro y los archivos subidos, en el servidor de despliegue. Los permisos se asignan por función. Cada persona puede tener acceso a sus propios datos, a los de su campus o a todos. Para quienes trabajan en varios campus, se puede especificar cuáles pueden gestionar. Los administradores pueden consultar el «Registro de actividad».

Si usa Docker, ejecute `./deploy.sh backup` fuera del horario de clases. El servicio se detiene brevemente durante la copia de seguridad. Guarde en otro dispositivo el archivo comprimido que se genera en `backups/`. Contiene la configuración, los archivos subidos y la base SQLite local. Las bases externas MySQL, MariaDB o PostgreSQL requieren una copia de seguridad aparte.

XueHang registra el avance de los trámites de inmigración, pero **no se conecta al sistema de presentación de solicitudes de inmigración**. Las alertas de horas de trabajo se basan en los turnos registrados. El personal verifica los cobros y reembolsos antes de registrarlos. **No se ofrecen pagos en línea ni reembolsos automáticos.** Los recordatorios por correo requieren configurar SMTP. Antes de generar enlaces para subir documentos o para los tutores, guarde la «URL del sistema» en «Configuración de correo (SMTP)».

## Documentación

- Primeros pasos: [Guía de inicio (en inglés)](docs/快速上手.en.md) · [Guía de uso (en chino)](docs/使用指南.md) · [Descripción de funciones (en chino)](docs/功能介绍.md)
- Instalación y mantenimiento: [Despliegue (en chino)](docs/部署指南.md) · [Actualización (en chino)](docs/升级说明.md) · [Seguridad (en chino)](docs/安全说明.md)
- Desarrollo: [Convenciones de desarrollo (en chino)](docs/开发约定.md) · [Convenciones de i18n (en chino)](docs/i18n约定.md) · [Licencias de terceros (en chino)](docs/第三方许可.md)

## Tecnologías y contribuciones

| Componente | Tecnologías |
|---|---|
| Entorno de ejecución | Node.js 22.x a partir de 22.12, o la versión 24 o posterior. Workspaces de npm y TypeScript |
| Servidor `server/` | Fastify 5, Prisma 7 (esquema en varios archivos y adaptadores de controladores), Zod 4, JWT, bcrypt, Nodemailer |
| Base de datos | SQLite (por defecto), MySQL / MariaDB, PostgreSQL |
| Interfaz `web/` | Vue 3, Vite 8, Element Plus, Pinia, Vue Router, vue-i18n 11 |
| Exportación | ExcelJS |
| Permisos y comprobaciones | 70 permisos, 41 scripts de comprobación (`scripts/check-*.mts`) |

Desde la raíz del repositorio, ejecute `npm install`. Abra dos terminales y ejecute `npm run dev:server` en una y `npm run dev:web` en la otra. Si aún no ha configurado la base de datos, abra `http://localhost:5173` y siga el asistente de instalación. El portal del estudiante está en `/portal`.

Puede [notificar problemas y proponer funciones](https://github.com/MRTangwin8/XueHang/issues). Al informar de un problema, indique la versión, el perfil utilizado, los pasos que siguió y el resultado que obtuvo.

Si necesita ayuda con el despliegue, escriba a [mrtangwin8@gmail.com](mailto:mrtangwin8@gmail.com).

## Licencia

XueHang se distribuye bajo la [licencia Apache 2.0](LICENSE). Consulte [NOTICE](NOTICE) para conocer los avisos de derechos de autor y las atribuciones a terceros.
