[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · [Español](README.es.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

# XueHang · Plataforma de gestión educativa

CRM y sistema de gestión educativa de código abierto para escuelas de japonés, academias de preparación de exámenes, centros de apoyo escolar y formación profesional. El personal gestiona desde la primera consulta hasta la publicación de las notas. El alumnado puede consultar horarios, entregar tareas y presentar solicitudes desde el móvil.

Preparación de exámenes en Japón (predeterminada), apoyo escolar en China, idiomas y plantilla general simplificada. Personalice exámenes, certificados, materias, campos y listas. La reimportación conserva los datos existentes. Importe también las materias impartidas con un clic y edítelas después.

Guías en chino: [Funciones](docs/功能介绍.md) · [Guía de uso](docs/使用指南.md) · [Despliegue](docs/部署指南.md)

![Panel](docs/screenshots/en/dashboard.png)

## Funciones destacadas

Las siguientes funciones están desactivadas de forma predeterminada. Actívelas por separado en «Reglas de negocio»: **Activar la gestión por períodos** · **Activar gestión de residencia** · **Controlar horas de trabajo a tiempo parcial** · **Activar facturas y recibos** · **Activar boletín**. Las notificaciones de LINE se activan en «Ajustes de notificaciones de LINE».

- **Plantillas sectoriales** — Al instalar, elija entre 10 plantillas: preparación de exámenes en Japón, escuela de japonés, universidad o centro de formación profesional, refuerzo escolar en Japón, refuerzo escolar en China, academia de idiomas, estudios en Europa y Norteamérica, arte y música, formación y certificación profesional y una plantilla general simplificada. Puede volver a importar una plantilla en cualquier momento y activar durante la importación las funciones recomendadas, como la gestión de residencia o la gestión académica por períodos.
- **Gestión de notas** — Cree exámenes mensuales, simulacros, parciales y finales con plantillas por materia. Pegue notas desde Excel y obtenga la nota global por suma, promedio o entrada manual. Consulte puestos, medias, tasas de aprobados, distribución y evolución individual. Exporte a Excel y publique en el portal.
- **Exámenes y certificados** — Configure niveles, máximos, materias, convocatorias y meses fijos para JLPT, EJU, IELTS (promedio), TOEFL, Zhongkao, Gaokao o CET.
- **Fichas personalizadas** — Decida qué campos se ven y cuáles son obligatorios. Cambie «Estudios» por «Curso» o «Escuela de idiomas» por «Centro actual».
- **Del primer contacto a la matrícula** — Asuma contactos de la bolsa común y registre seguimiento, matrícula, paquetes de clases, pagos y reembolsos.
- **Reserva de aulas** — Clases grupales, individuales (VIP) y otras reservas comparten calendario. Repita clases cada semana o cada varias semanas, evitando festivos, con detección de conflictos de aula, docente y estudiante.
- **Avisos de cambios y suscripción al calendario** — Alumnos y docentes reciben un aviso cuando se añade, mueve o cancela una clase, con los cambios relacionados en un solo mensaje. El horario se puede añadir a Google, Outlook o Apple Calendar.
- **Saldo de horas** — Distinga horas individuales totales, confirmadas, pendientes y disponibles. El estudiante puede confirmarlas o el centro activar la confirmación automática tras la clase.
- **Servicios educativos** — Asistencia, citas de orientación y entrevistas, revisión de documentos, cobro de impresiones, avisos y descargas.
- **Tareas por sesión** — Añada adjuntos, fecha límite y calificación opcional. Se admite texto, fotos, PDF y audio. Califique y comente cada entrega, devuelva fotos anotadas o pida otra versión. Se conserva el historial. Hay recordatorios manuales y automáticos antes del plazo y una cola común de tareas, respuestas abiertas y documentos.
- **Contenido del curso** — Genere unidades desde las sesiones con archivos, enlaces de vídeo, texto, pruebas y tareas para antes, durante y después de clase. Programe la publicación, copie a otros grupos, consulte aperturas y transfiera las notas de tareas. El alumnado accede desde «Mis cursos».
- **Alertas y seguimiento** — El tutor recibe y confirma alertas configurables por ausencias consecutivas, tareas vencidas o baja asistencia. Se excluyen permisos, clases sin pasar lista y exenciones. La ficha muestra asistencia, tareas y pruebas de 30 o 90 días, temas difíciles, saldo VIP y próximos pasos de la orientación.
- **Registro de asistencia** — Proyecte un código que cambia cada 30 segundos y un QR. Al introducirlo o escanearlo se actualiza la lista. Se señalan dispositivos repetidos, se puede exigir la red del centro y se registran correcciones.
- **Banco de preguntas y pruebas** — Selección simple y múltiple, verdadero/falso, ordenación, huecos y respuestas abiertas de corrección docente con lecturas y audios compartidos. Importe Excel o JSON de la herramienta de vocabulario EJU, elija preguntas fijas o aleatorias, limite reproducciones y asigne por grupo o estudiante. Incluye cuaderno de errores, práctica libre, pruebas públicas con alta opcional de contactos, corrección automática, exportación Excel y transferencia de notas. El análisis muestra dificultad, discriminación, opciones, fiabilidad KR-20 y avisa de claves dudosas o distractores demasiado atractivos.
- **Retribución docente** — Al confirmar la sesión se genera una solicitud por hora, clase o número de asistentes, con tarifa fija o multiplicador personal. Acumule complementos nocturnos, festivos y de fin de semana sobre la duración prevista o fichada. Los cambios y cancelaciones generan recálculos o ajustes aprobables en lote con filtros. Transporte por día.
- **Permisos** — Acceso por cargo a datos propios, de sede o globales y sedes adicionales por cuenta. Por defecto, gestión académica programa las clases grupales. Separe consulta, entrada, publicación y gestión de notas. Defina el ámbito de cada revisor de nóminas y use el administrador de solo lectura para auditorías o demostraciones.
- **Horario del alumnado** — En la vista semanal o mensual se muestran clases grupales e individuales, aula, docente, asistencia y registro. Las horas individuales se confirman allí al terminar.
- **Dos portales** — Accesos independientes para personal y alumnado, adaptados a móviles y disponibles en ocho idiomas.
- **Despliegue** — Imagen Docker, script de instalación y asistente web con SQLite, MySQL, MariaDB o PostgreSQL. SMTP permite enviar avisos y recuperar contraseñas.
- **De la captación a la renovación** — El tablero de admisiones agrupa los contactos por etapa. El calendario permite planificar llamadas, reservar clases de prueba y registrar impresiones. Tras la matrícula, controle las horas individuales restantes, las renovaciones, las cuotas y los pagos vencidos.
- **Cursos y recuperación** — El profesorado organiza materiales, tareas y pruebas por unidad y programa anuncios para cada grupo. Quien falta a clase recibe un paquete con contenidos publicados, tareas y enlaces a grabaciones. Completarlo no modifica la asistencia.
- **Práctica con corrección inmediata** — Cada respuesta de corrección automática se puede comprobar y consultar con su explicación. Una vez comprobada, queda bloqueada. La práctica no cuenta para la nota. En las pruebas evaluables se pueden ajustar tiempos e intentos por estudiante y analizar dificultad, discriminación y distribución de respuestas.
- **Libro de calificaciones e informes bilingües** — Pondere por categoría las pruebas, tareas, exámenes, asistencia y notas manuales. Los ajustes requieren justificación. Publique informes de aprendizaje del período seleccionado en uno o dos idiomas para el alumnado.
- **Gestión académica por períodos** — Configure períodos, franjas horarias, horarios y programas. Gestione la inscripción por orden de llegada o sorteo, con lista de espera. Una vez que secretaría valide las notas del profesorado, revise el promedio (GPA) y los créditos necesarios y emita certificados de notas en chino, japonés o inglés.
- **Solicitudes** — Formularios personalizados, adjuntos, aprobación en uno o dos pasos, devolución para completar datos y descarga del resultado. Funciona sin activar la gestión por períodos.
- **Acceso a centros de Japón** — Organice las preferencias por centro y convocatoria, compruebe documentos y fechas y registre comentarios sobre pruebas y entrevistas. Distinga entre personas admitidas y plazas ofrecidas. Cada estudiante solo puede consultar su propio progreso.
- **Importación masiva** — Importe desde Excel contactos, fichas básicas del alumnado y borradores de notas del período.
- **Gestión de residencia en escuelas de japonés** — En «Lista de residencias», consulte la situación migratoria, la fecha de vencimiento y el permiso para realizar actividades adicionales. Reciba avisos escalonados, calcule la asistencia por unidades lectivas, intervenga ante tasas bajas persistentes y exporte tres informes Excel en japonés y chino.
- **Facturas y recibos** — Emita facturas en lote por pedido, cuota o clase y un recibo por cada pago. Imprima en japonés, chino o inglés y configure el destinatario, el sello, los datos bancarios y la forma de mostrar el impuesto. Los estudiantes reciben recordatorios automáticos antes del vencimiento de cada cuota y de nuevo si se retrasan en el pago.
- **Horas de trabajo a tiempo parcial** — Los estudiantes registran sus turnos. El profesorado recibe un aviso si la suma de todos los empleos supera las 28 horas en cualquier período de 7 días consecutivos o las 8 horas diarias durante las vacaciones largas, o si el estudiante carece de un permiso de trabajo válido.
- **Notificaciones de LINE** — Al vincular su cuenta de LINE, el personal y los estudiantes reciben también por LINE las notificaciones internas. Para las notas, la matrícula y otros temas sensibles, solo se muestran la categoría y el enlace de acceso.
- **Control de horas lectivas** — Consulte las unidades lectivas de cada clase por curso académico, semana o mes. Detecte a tiempo si faltan clases en el horario tomando como referencia los requisitos de los centros acreditados de enseñanza de japonés: 760 unidades lectivas y 35 semanas lectivas al año.
- **Boletín para tutores** — Registre hasta tres tutores por estudiante y envíeles enlaces temporales de solo lectura por correo, sin crear cuentas. El boletín mensual y la página respetan la privacidad del estudiante. El centro decide si los menores pueden desactivar el acceso.

## Capturas de pantalla

| Reserva de aulas | Vista semanal |
|---|---|
| ![Reserva de aulas](docs/screenshots/en/schedule-board.png) | ![Vista semanal](docs/screenshots/en/schedule-week.png) |

| Registro de notas | Estadísticas |
|---|---|
| ![Registro de notas](docs/screenshots/en/grades-entry.png) | ![Estadísticas](docs/screenshots/en/grades-stats.png) |

| Evolución de notas | Exámenes y certificados |
|---|---|
| ![Evolución de notas](docs/screenshots/en/student-grades.png) | ![Exámenes y certificados](docs/screenshots/en/student-form.png) |

| Plantillas sectoriales | Tipos de examen |
|---|---|
| ![Plantillas sectoriales](docs/screenshots/en/settings-presets.png) | ![Tipos de examen](docs/screenshots/en/settings-exams.png) |

| Contactos | Informes CRM |
|---|---|
| ![Contactos](docs/screenshots/en/crm-customers.png) | ![Informes CRM](docs/screenshots/en/crm-stats.png) |

| Ficha del estudiante | Pedidos |
|---|---|
| ![Ficha del estudiante](docs/screenshots/en/student-detail.png) | ![Pedidos](docs/screenshots/en/orders.png) |

| Mi horario | Inicio del estudiante |
|---|---|
| ![Mi horario](docs/screenshots/en/portal-timetable.png) | ![Inicio del estudiante](docs/screenshots/en/portal-home.png) |

| Horario | Búsqueda global |
|---|---|
| ![Horario](docs/screenshots/en/timetable.png) | ![Búsqueda global](docs/screenshots/en/global-search.png) |

| Moneda | Sedes gestionadas |
|---|---|
| ![Moneda](docs/screenshots/en/rules-currency.png) | ![Sedes gestionadas](docs/screenshots/en/user-managed-campuses.png) |

| Interfaz en inglés | Interfaz en japonés |
|---|---|
| ![Interfaz en inglés](docs/screenshots/en-grades-stats.png) | ![Interfaz en japonés](docs/screenshots/ja-settings-presets.png) |

<p align="center">
  <img src="docs/screenshots/en/mobile-portal-timetable.png" alt="Horario móvil" width="260" />
  <img src="docs/screenshots/en/mobile-portal-grades.png" alt="Notas en el móvil" width="260" />
  <img src="docs/screenshots/en/mobile-board.png" alt="Aulas en el móvil" width="260" />
</p>

| Prueba | Reglas salariales |
|---|---|
| ![Prueba](docs/screenshots/en/quiz-player.png) | ![Reglas salariales](docs/screenshots/en/wage-rules.png) |

| Entregas | Corrección |
|---|---|
| ![Entregas](docs/screenshots/en/hw-detail.png) | ![Corrección](docs/screenshots/en/hw-grade.png) |

| Contenido del curso | Mis cursos |
|---|---|
| ![Contenido del curso](docs/screenshots/en/course-space.png) | ![Mis cursos](docs/screenshots/en/portal-course.png) |

| Alertas del alumnado | Registro de asistencia |
|---|---|
| ![Alertas del alumnado](docs/screenshots/en/alerts.png) | ![Registro de asistencia](docs/screenshots/en/checkin-dialog.png) |

## Resumen de funciones

| Módulo | Funciones |
|---|---|
| Centro de información | Avisos y archivos recientes, tareas por cargo, clases y citas de hoy, informes diarios propios y del equipo |
| CRM | Contactos propios, compartidos y totales, seguimiento, canales, colaboradores, informes y clasificación |
| Alumnado | Matrícula, estudiantes asignados y todos, expedientes, exámenes, certificados, admisiones, notas, pedidos, pagos, devoluciones, cursos y paquetes |
| Gestión académica | Reserva de aulas, horarios, vista mensual, clases periódicas, clases individuales y grupales, aulas |
| Área docente | Avisos, horario, estudiantes asignados, registro de clases, descargas y solicitudes de pago |
| Servicios educativos | Asistencia, reserva y registro de orientaciones y entrevistas, revisión, impresión, anuncios y materiales |
| Tareas | Por sesión o grupo, lista de entregas, corrección, reenvío, avisos de plazo, pendientes y traslado de notas |
| Contenido | Unidades antes, durante y después de clase, generación, publicación programada o en bloque, visitas, avisos y copia entre grupos |
| Alertas y asistencia | Ausencias seguidas, retrasos y baja asistencia, confirmación, resumen individual, proyección de clave y QR, dispositivos repetidos, restricción IP e historial |
| Ajustes de pruebas | Ampliación individual de plazos, intentos y duración |
| Aprendizaje | Corrección por pregunta, recuperación de clases, avisos programados por grupo e informes en uno o dos idiomas |
| Libro de calificaciones | Pruebas, tareas, exámenes, asistencia y entradas manuales ponderadas, exenciones, historial de ajustes y publicación |
| Períodos y matrícula (desactivados por defecto) | Franjas, catálogo, horarios, inscripción, lista de espera, sorteo, notas, GPA, requisitos de graduación y certificados en chino, japonés o inglés |
| Solicitudes | Formularios personalizados, adjuntos, aprobación en uno o dos pasos, devolución para completar datos y descarga del resultado. Funciona sin activar la gestión por períodos. |
| Encuestas y evaluación docente | Respuestas anónimas o identificadas, evaluación por grupo, avisos, resúmenes y alta en CRM con consentimiento en encuestas públicas |
| Operaciones | Etapas de captación, calendario de seguimiento, reservas y comentarios de clases de prueba, saldo VIP, renovaciones, cuotas, impagos y totales por moneda |
| Admisiones en Japón | Centros, convocatorias, preferencias, documentos, calendario, exámenes, entrevistas, personas admitidas y ofertas; consulta sin edición para estudiantes |
| Importación masiva | Contactos, fichas básicas del alumnado y borradores de notas del período desde Excel |
| Gestión de residencia (desactivada por defecto) | Historial, vencimientos, asistencia por unidad, clases sin lista aparte, orientación y tres informes Excel en chino y japonés |
| Facturas y recibos (desactivados por defecto) | Facturación en lote, recibos, reemisión y anulación, registro de documentos, impresión en japonés, chino o inglés, avisos de vencimiento de cuotas y consulta en el portal del estudiante |
| Horas de trabajo a tiempo parcial y horas lectivas | Registro de turnos, avisos al superar las 28 horas o el límite diario en vacaciones largas, declaración mensual, exportación a Excel y control de unidades lectivas por clase |
| Notificaciones de LINE (desactivadas por defecto) | Vinculación de la cuenta personal de LINE, envío por categoría, seguimiento del consumo, el límite y los errores, envío de prueba |
| Boletín para tutores (desactivado por defecto) | Contactos, enlaces temporales de solo lectura por correo, boletín mensual, privacidad y reglas para menores |
| Recursos humanos | Revisión de pagos, resumen individual, exportación a Excel y alcance de revisión |
| Configuración | Nombre, logo, acceso, colores, reglas, listas, plantillas, exámenes, notas, fichas, correo, identificadores, cargos, sedes, materias y registro |
| Portal del estudiante | Inicio, semana o mes con grupos y clases individuales, cursos, tareas, asistencia, pruebas, notas, horas, citas, revisión, impresión, avisos y descargas |

Los menús y acciones dependen de los permisos. Reglas y límites — Guías en chino: [Funciones](docs/功能介绍.md)

## Plantillas sectoriales

| Plantilla | Exámenes y certificados | Modelos de notas | Datos del estudiante |
|---|---|---|---|
| Preparación en Japón (predeterminada) | JLPT, EJU (3 convocatorias, 8 materias), TOEFL, TOEIC, IELTS | Simulacros EJU de letras y ciencias, JLPT y prueba por materia | Expediente completo de admisión |
| Escuela de japonés | JLPT por sección, EJU, J.TEST, NAT-TEST, BJT, JFT-Basic | Exámenes parciales y finales de 6 asignaturas, prueba de nivel, simulacros de JLPT y EJU, prueba por materia | Añade el nivel del grupo y los resultados de acceso a otros estudios o al empleo. Se recomienda activar la gestión de admisiones y de residencia, el control de horas de trabajo a tiempo parcial y la facturación |
| Universidad / escuela de formación profesional | JLPT, EJU, TOEIC | Evaluación continua y examen final, teoría y práctica, prueba por materia | «Tipo de matrícula» sustituye a «Área de estudios» y se añade la trayectoria tras la graduación. Se recomienda activar la gestión académica por períodos, la gestión de residencia y la facturación |
| Centro de refuerzo escolar (Japón) | Exámenes de acceso a secundaria y al bachillerato, Common Test for University Admissions, EIKEN, Kanji Kentei, Suken | Primaria: 4 asignaturas; secundaria: 5 asignaturas; simulacro de bachillerato y prueba por materia | Usa los cursos del sistema japonés y oculta el visado y la fecha de llegada a Japón. Se recomienda activar el boletín para las familias y la facturación |
| Apoyo escolar en China | Zhongkao, Gaokao (chino, matemáticas, idioma extranjero, física, química, biología, política, historia y geografía), Cambridge English y concursos | Primaria: chino, matemáticas e inglés; secundaria: 5 materias; bachillerato: ciencias o letras; prueba por materia | Curso y centro actual sustituyen a titulación y escuela de idiomas; se ocultan visado y llegada a Japón |
| Idiomas | IELTS (media), TOEFL (escala de 120 puntos y escala de 1 a 6 desde 2026), TOEIC, CET-4/6, JLPT por sección | Simulacros de IELTS, TOEFL, TOEIC y JLPT, prueba por materia | «Nombre en inglés» sustituye a la transcripción en alfabeto latino; se añaden el itinerario y el objetivo de aprendizaje |
| Estudios en Europa y Norteamérica | SAT, ACT, IB, A-Level, AP, GRE, GMAT, IELTS, TOEFL, Duolingo English Test, PTE Academic | Simulacros de SAT, IELTS y TOEFL, prueba por materia | «Nombre en inglés» sustituye a la transcripción en alfabeto latino; los tipos de documento se adaptan a las solicitudes de admisión en el extranjero. Se recomienda activar la facturación |
| Escuela de arte y música | Prueba práctica de artes plásticas, prueba práctica de música, prueba común de acceso a escuelas de arte, examen de nivel musical, concursos y exposiciones | Práctica artística, práctica musical, evaluación del portafolio y prueba por materia | Añade el itinerario y oculta el visado y la fecha de llegada a Japón. Se recomienda activar la facturación |
| Formación y certificación profesional | Nissho Bookkeeping, IT Passport, Fundamental Information Technology Engineer Examination, Specified Skilled Worker (SSW) Skills Test, JFT-Basic, JLPT, TOEIC | Teoría y práctica, simulacros de Nissho Bookkeeping (Grade 2 y Grade 3) y prueba por materia | Añade el itinerario y el objetivo de aprendizaje. Se recomienda activar la facturación |
| General simplificada | Certificados y niveles | Teoría y práctica, prueba por materia | Campos básicos |

La importación no elimina datos. Los tipos de examen con notas registradas conservan su configuración y solo se ocultan si no figuran en la nueva plantilla. Las opciones anteriores de las listas desplegables se conservan ocultas. A la lista de materias impartidas solo se añaden las nuevas.

## Idiomas

Chino simplificado (`zh-CN`) · Inglés (`en`) · Japonés (`ja`) · Francés (`fr`) · Español (`es`) · Ruso (`ru`) · Portugués de Brasil (`pt`) · Alemán (`de`)

El navegador recuerda el idioma elegido en el selector. Se traducen exámenes, materias y opciones de las plantillas, pero no etiquetas propias, nombres ni avisos.

## Tecnologías

| Capa | Tecnología |
|---|---|
| Entorno | Node.js 22+ · npm workspaces · TypeScript |
| Servidor `server/` | Fastify 5 · Prisma 7 (esquema en varios archivos y adaptadores de controladores) · Zod 4 · JWT · bcrypt · Nodemailer |
| Base de datos | SQLite · MySQL / MariaDB · PostgreSQL |
| Interfaz `web/` | Vue 3 · Vite 8 · Element Plus · Pinia · Vue Router · vue-i18n 11 |
| Exportación | ExcelJS |

## Inicio rápido

### Despliegue de Docker con un comando (recomendado)

```bash
git clone https://github.com/MRTangwin8/XueHang.git
```

```bash
cd XueHang && ./deploy.sh
```

Por defecto, el servicio solo escucha en el puerto local 8080. Configure un proxy inverso HTTPS con Nginx o IIS. Abra el sitio, introduzca el código de la terminal, elija la base de datos y la plantilla y cree un administrador. Se usa SQLite por defecto. También puede conectar un servidor MySQL, MariaDB o PostgreSQL existente. Los archivos persistentes se guardan en `./data`.

El script crea la imagen, inicia el servicio y muestra el código. Para una prueba rápida — `DIRECT=1 ./deploy.sh` → `http://server-ip:8080`.

Haga copias independientes de las bases externas. Proxy, actualizaciones, copias, demo de solo lectura e instalación sin Docker — Guías en chino: [Despliegue](docs/部署指南.md)

### Ejecución desde el código fuente

```bash
npm install
npm run dev:server
```

```bash
npm run dev:web
```

Se recomienda Node.js 24. Desde la raíz del repositorio, inicie el servidor y la interfaz en terminales distintas. Si no ha definido `DATABASE_URL`, abra `http://localhost:5173/` y use el código de la terminal o de `server/.install-token`. El alumnado accede por `/portal`. Antes de pasar a producción, ejecute `cd web && npm run build`.

El asistente configura la base, el sitio, la sede, la plantilla y el administrador y activa la aplicación en el mismo proceso. Use un proxy inverso en producción. Guías en chino: [Despliegue](docs/部署指南.md)

### Desarrollo local y demostración

Para una demostración local aislada, copie `server/.env.example` a `server/.env`, conserve la URL de SQLite de desarrollo y defina un `JWT_SECRET` aleatorio.

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Inicialice la base de demostración desde la raíz del repositorio:

```bash
npm run db:generate -w server
cd server && npx prisma db push && npm run db:seed && cd ..
```

Inicie los servicios en dos terminales:

```bash
npm run dev:server
```

```bash
npm run dev:web
```

Personal: `http://localhost:5173/` · Estudiantes: `http://localhost:5173/portal`

### Cuentas de demostración

| Rol | Cuenta | Contraseña |
|---|---|---|
| Superadministrador | `admin` | `admin123` |
| Gestión académica | `jw01` | `123456` |
| Ventas | `sales01` | `123456` |
| Docente | `t01`–`t04` | `123456` |
| Administración | `sw01` | `123456` |
| Administrador de solo lectura (demo) | `demo` | `demo123456` |
| Portal del estudiante | `S2026001`–`S2026006` | `123456` |

Estas cuentas solo existen en la base local de demostración creada con `npm run db:seed`. Si se importan los datos de ejemplo con el asistente, se bloquean automáticamente. Un administrador debe desbloquearlas y restablecer las contraseñas.

## Documentación

Guías en chino:

| Documento | Contenido |
|---|---|
| [Funciones](docs/功能介绍.md) | Funciones, reglas y límites |
| [Guía de uso](docs/使用指南.md) | Operaciones de administración, gestión académica, ventas, docentes, secretaría y estudiantes |
| [Despliegue](docs/部署指南.md) | Instalación, bases, compilación, proxy, copias y puesta en producción |
| [Notas de actualización](docs/升级说明.md) | Pasos por versión, comprobaciones posteriores, reversión y reutilización de una base existente |
| [Seguridad](docs/安全说明.md) | Medidas, problemas conocidos y comprobaciones previas |
| [Licencias de terceros](docs/第三方许可.md) | Auditoría de licencias de dependencias |
| [Normas de desarrollo](docs/开发约定.md) · [Localización](docs/i18n约定.md) | Directorios, API y traducciones |

## Seguridad y copias de respaldo

Se protegen las contraseñas con hash, se limitan los intentos fallidos y se comprueban JWT y permisos de API. Se validan el tipo y la firma de los archivos, se exige iniciar sesión para acceder a ellos y se registran las operaciones. Utilice HTTPS y un `JWT_SECRET` aleatorio robusto, desactive las cuentas de demostración y haga copias de la base y los archivos subidos. Configure SMTP para avisos, enlaces y recuperación de contraseñas. Los enlaces para tutores requieren también la URL pública (`siteUrl`). Antes de publicar — Guías en chino: [Seguridad](docs/安全说明.md)

## Licencia

[Apache License 2.0](LICENSE) · Derechos de autor y avisos de terceros: [NOTICE](NOTICE)

## Comentarios y soporte

- Solicitudes de funciones y errores: [GitHub Issues](https://github.com/MRTangwin8/XueHang/issues)
- Ayuda con el despliegue: [mrtangwin8@gmail.com](mailto:mrtangwin8@gmail.com)
