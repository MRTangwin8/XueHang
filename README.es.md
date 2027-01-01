[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · [Español](README.es.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

# XueHang · Plataforma de gestión educativa

XueHang es un sistema de código abierto para gestionar las admisiones y la actividad académica. Lo pueden usar centros de refuerzo escolar, academias de idiomas y centros que preparan a estudiantes para la universidad o para estudiar en el extranjero. También sirve para escuelas de japonés, universidades y centros de formación profesional. Los asesores registran las consultas y las clases de prueba. Al formalizar la matrícula, pueden convertir la ficha del cliente en una ficha de estudiante. El personal de gestión académica, los docentes y el equipo de finanzas consultan después la información que les corresponde según sus permisos. La versión actual es v1.8.3.

- **Sin coste de licencia**: el centro no paga licencias por el uso interno del programa.
- **Configuración según el tipo de centro**: al instalar el sistema, elija una de las 10 plantillas. Cada una incluye tipos de examen, plantillas de calificaciones y campos para las fichas. Puede modificarlos más adelante.
- **En el móvil y en el ordenador**: la interfaz está disponible en 8 idiomas.
- **Conserve los números de estudiante**: use «[Importar alumnos matriculados](docs/快速上手.en.md#existing-student-rosters)» para incorporar la lista de Excel sin cambiar los números actuales (guía en inglés).

**[Abrir la demo en línea](https://xuehangcrm-test.amiya.fun/)**. Elija un perfil, como estudiante, docente o gestión académica, y entre sin registrarse. Tendrá su propia copia de los datos y podrá cambiar lo que quiera. Se borra tras 15 minutos de inactividad o, como máximo, a las 2 horas. Los datos de demostración están en chino, pero la interfaz está disponible en 8 idiomas. No introduzca datos personales reales.

[Probar XueHang](#probar-xuehang) · [Uso según el tipo de centro](#uso-según-el-tipo-de-centro) · [Guía de inicio por perfil (en inglés)](docs/快速上手.en.md)

![El Centro de información reúne pedidos vencidos, alertas de estudiantes, notas pendientes de validación y solicitudes de pago de docentes](docs/screenshots/en/start-office.png)

## Con y sin un sistema de gestión

Muchos centros trabajan con grupos de mensajería, Excel y listas en papel. Así cambian las mismas tareas:

| | Sin un sistema de gestión | Con XueHang |
|---|---|---|
| **Seguir una consulta** | Las conversaciones quedan en la mensajería de cada asesor. Si otra persona toma el relevo, empieza de cero. | Cada contacto queda registrado en la ficha del cliente. Quien toma el relevo puede consultarlo todo. |
| **Cambiar una clase** | Hay que comprobar si el aula y el docente están libres, corregir el horario en Excel y avisar a cada persona. | XueHang avisa si el aula, el docente o un estudiante ya están ocupados. Al guardar, se actualiza el horario de todos. También se puede enviar una notificación dentro del sistema. |
| **Horas de clases individuales** | Cada clase se marca a mano en una tabla. Para saber cuántas horas quedan, hay que buscar en los registros. Es fácil no darse cuenta de que se acaban. | Las horas se reservan con la clase y se descuentan al confirmarla. El estudiante consulta su saldo en el móvil. Una lista muestra a quiénes les quedan pocas horas. |
| **Asistencia a clases grupales** | Se pasa lista en papel y se copia a Excel a fin de mes. Es difícil ver en qué clases faltó pasar lista. | El docente pasa lista con el móvil. El porcentaje de asistencia se calcula solo. Las clases con registros pendientes aparecen en una lista. |
| **Recoger las tareas** | Las tareas se pierden en un grupo de mensajería. Para saber quién no ha entregado, hay que revisar la conversación. | Los estudiantes entregan las tareas desde el móvil y el docente las corrige en un solo lugar. Se ve quién no ha entregado. Antes del plazo se envía un recordatorio. |
| **Detectar a quien se queda atrás** | Las faltas seguidas o las tareas sin entregar suelen pasar inadvertidas hasta fin de mes, o hasta que pregunta la familia. | El docente responsable recibe un aviso si un estudiante falta varias veces seguidas, acumula tareas sin entregar o tiene poca asistencia. |
| **Reclamar pagos** | Hay que comparar extractos y tablas para saber quién no ha pagado, y luego escribir a cada persona. | Con los plazos definidos, se ve quién debe, cuánto y con cuántos días de retraso. Si las facturas y los recibos están activados y los estudiantes pueden verlos, reciben un aviso antes del vencimiento. |
| **Calcular el pago a docentes** | A fin de mes se cuentan las clases una por una. | Defina las reglas de pago y active la creación automática de solicitudes. Cada clase confirmada genera una, y a fin de mes se revisan juntas. |

![Horario semanal de clases grupales e individuales por franjas horarias, con filtros por docente, grupo y aula](docs/screenshots/en/start-week.png)

## Uso según el tipo de centro

Cada apartado corresponde a una plantilla disponible durante la instalación. Consulte la que mejor se adapte a su centro.

### Centro de refuerzo escolar (China)

- La ficha incluye el curso, el centro donde estudia el alumno, su tutor legal y el teléfono de los padres. Puede indicar el tipo de apoyo: refuerzo en todas las asignaturas, refuerzo en una sola, ampliación o preparación para concursos.
- Los docentes introducen las notas de los exámenes mensuales, parciales y finales. El sistema calcula la media, el porcentaje de aprobados y la clasificación. El centro decide si los estudiantes pueden ver su puesto.
- Las notas del Zhongkao y del Gaokao se registran por asignatura. Se guardan en la misma ficha que las notas del curso.

### Centro de refuerzo escolar (Japón)

- La plantilla incluye las pruebas de acceso a secundaria y bachillerato y la prueba común de acceso a la universidad en Japón. También puede registrar los resultados de EIKEN, Kanji Kentei y Suken.
- Hay plantillas de calificaciones para cuatro asignaturas de primaria, cinco de secundaria y los simulacros de examen de bachillerato.
- Active «Boletín para tutores», registre el correo electrónico de los padres y pulse «Enviar enlace». Sin crear una cuenta, podrán consultar los registros de asistencia y las notas publicadas de los exámenes del centro que se hayan compartido con ellos.

### Academia de idiomas

- La plantilla incluye IELTS, TOEFL, TOEIC, CET-4, CET-6 y JLPT. También puede ofrecer cursos de coreano, francés, alemán, español y otros idiomas.
- La ficha conserva todos los resultados, desde la prueba de nivel inicial hasta los simulacros completos. En los simulacros del IELTS se registran por separado la comprensión oral, la expresión oral, la lectura y la escritura. El sistema calcula la media.
- Los docentes pueden redactar preguntas y preparar pruebas. Los estudiantes pueden responder desde el móvil. El sistema corrige automáticamente las preguntas de respuesta objetiva.

### Estudios en Europa y Norteamérica

- La plantilla incluye SAT, ACT, A-Level, IB, AP, GRE y GMAT. También incluye exámenes de idiomas como IELTS y TOEFL.
- Los estudiantes envían en línea sus ensayos personales y los textos complementarios de la solicitud. Los docentes les devuelven una versión corregida con comentarios.
- Puede consultar en un mismo lugar los centros elegidos, los documentos de cada solicitud y los plazos.

### Academia de preparación para Japón

- Hay plantillas para los simulacros del EJU de humanidades y de ciencias. Por defecto, puede registrar por asignatura los resultados de hasta tres convocatorias oficiales del EJU por estudiante.
- La ficha reúne las preferencias de centro, los plazos de solicitud y los resultados de admisión.
- Los docentes pueden corregir las cartas de motivación en línea. Los estudiantes pueden reservar en línea una entrevista de práctica.

### Escuela de japonés

- Puede consultar por período de ingreso el estado de la documentación de admisión y del trámite del certificado de elegibilidad para residir en Japón (COE). La lista indica a quién le faltan documentos y quién debe corregirlos.
- El sistema suma las horas de todos los empleos a tiempo parcial de cada estudiante. Avisa si se supera el límite o si se acerca la fecha de vencimiento del estatus de residencia en Japón.
- Una vez confirmados los porcentajes de asistencia del mes, las cifras quedan fijas. No cambian aunque el estudiante pase a otro grupo.
- El sistema solo registra el avance de los trámites. **No puede presentar solicitudes ante las autoridades de inmigración en nombre del centro.**

### Universidad / escuela de formación profesional

- Las plazas se asignan por orden de inscripción, por sorteo o por decisión de la secretaría académica. Si se asignan por orden de inscripción y se agotan, los estudiantes pueden apuntarse a una lista de espera. Si alguien se da de baja, la plaza se asigna a la primera persona de la lista de espera que siga cumpliendo los requisitos de matrícula.
- Cuando la secretaría académica confirma las notas de las asignaturas, el sistema suma los créditos y calcula la nota media acumulada (GPA). Estos datos sirven para emitir expedientes de notas y comprobar si se cumplen los requisitos de graduación.
- Se registran las interrupciones temporales de los estudios, las reincorporaciones y las bajas definitivas. También se pueden emitir certificados de matrícula y de graduación.

### Escuela de arte y música

- Puede registrar pruebas prácticas, exámenes de nivel de música, concursos y exposiciones.
- En cada portafolio se puntúan por separado la creatividad, la técnica, el acabado y la expresión. Puede cambiar estos criterios.

### Formación y certificación profesional

- Puede registrar los resultados de Nissho Bookkeeping, IT Passport, Fundamental Information Technology Engineer Examination y las pruebas de competencias para trabajadores cualificados (SSW).
- En las evaluaciones del centro puede calificar por separado la teoría y la práctica.

Si ninguna plantilla se ajusta a su centro, elija «Centro de formación general (simplificado)». Empiece con pocos campos y añada los que necesite. Las funciones descritas están disponibles para todos los tipos de centro. Tras la instalación, puede activarlas en «Configuración del sistema».

## Funciones

| Área | Funciones |
|---|---|
| Captación y matrícula | Detección de fichas de clientes duplicadas, recordatorios de seguimiento, reserva de clases de prueba, reasignación de clientes, paquetes, pagos a plazos y renovaciones |
| Horarios y clases | Clases grupales, reserva de clases individuales, detección de conflictos de horario, control de asistencia, tareas, pruebas y envío de material de recuperación a estudiantes ausentes |
| Orientación y exámenes | Preferencias de centro, corrección de textos de candidatura, reserva de entrevistas, exámenes internos y resultados de exámenes externos |
| Secretaría de escuelas de japonés | Documentación de admisión, seguimiento del COE, vencimiento del estatus de residencia, horas de trabajo a tiempo parcial y confirmación de los porcentajes de asistencia |
| Expedientes y créditos | Matrícula en asignaturas, listas de espera, sorteos, expedientes de notas, comprobación de los requisitos de graduación y certificados |
| Finanzas y personal | Registro de cobros y reembolsos, avisos de pago y recibos, reglas de remuneración y revisión de solicitudes de pago |
| Avisos y comunicación con las familias | Avisos internos, recordatorios por correo electrónico, informes de aprendizaje y boletines de asistencia y notas para padres y tutores |

Para más detalles, consulte la [descripción de funciones (en chino)](docs/功能介绍.md).

## Capturas de pantalla

Despliegue cada apartado para ver las capturas con datos de demostración. Los nombres de personas y grupos que aparecen en las capturas proceden de los datos de demostración en chino.

<details>
<summary>Gestión académica: buscar aulas libres y programar clases</summary>

Consulte la ocupación de cada aula a lo largo del día. Pulse en una franja libre para programar una clase.

![Franjas libres y ocupadas de cada aula en un día, con la capacidad a la izquierda](docs/screenshots/en/start-rooms.png)

</details>

<details>
<summary>Docentes y estudiantes: usar el sistema en el móvil</summary>

Los docentes pueden consultar sus clases, pasar lista y corregir tareas. Los estudiantes pueden consultar el aula, registrar su asistencia y entregar tareas.

<img src="docs/screenshots/en/start-teacher.png" alt="Inicio del docente en el móvil: clase en curso, número de estudiantes a los que se pasó lista en la clase anterior y tareas por calificar" width="300"> <img src="docs/screenshots/en/start-student.png" alt="Inicio del estudiante: clases de hoy, tareas próximas a vencer y asuntos pendientes" width="300">

</details>

<details>
<summary>Secretaría universitaria: consultar la matrícula en asignaturas y las listas de espera</summary>

Cada asignatura muestra el número de estudiantes matriculados, el total de plazas y el número de personas en lista de espera.

![Presentación del proyecto de investigación: dos estudiantes matriculados, dos plazas y una persona en lista de espera](docs/screenshots/en/start-registration.png)

</details>

<details>
<summary>Secretaría de una escuela de japonés: seguir el estado de la documentación de admisión</summary>

La lista muestra el estado de la documentación de cada solicitante, el siguiente paso y la fecha límite.

![Lista de solicitantes con el estado de la documentación, el siguiente paso, el próximo plazo y la persona responsable](docs/screenshots/en/start-intake.png)

</details>

<details>
<summary>Secretaría de una escuela de japonés: confirmar los porcentajes de asistencia del mes</summary>

En la parte superior se indica en cuántas clases falta registrar la asistencia. Los estudiantes con menor porcentaje de asistencia aparecen primero.

![Confirmación mensual con 122 estudiantes, 4 clases con registros de asistencia pendientes y los porcentajes de asistencia más bajos primero (interfaz en inglés)](docs/screenshots/en/attendance-month.png)

</details>

<details>
<summary>Finanzas: registrar cobros y emitir recibos</summary>

Busque el aviso de pago del estudiante. Compruebe el ingreso en el extracto bancario y registre el cobro. A continuación, puede emitir el recibo.

![El registro incluye un aviso de pago de 9 000 CNY para la segunda cuota y documentos en yenes](docs/screenshots/en/start-ledger.png)

</details>

En la [guía de inicio (en inglés)](docs/快速上手.en.md) encontrará capturas e instrucciones para otros perfiles.

## Probar XueHang

Si solo quiere echar un vistazo, use la [demo en línea](https://xuehangcrm-test.amiya.fun/). Para instalar XueHang en su ordenador o servidor, siga estos pasos.

Pida ayuda a alguien que sepa usar la línea de comandos. Primero, instale Git, Docker y Docker Compose. Inicie Docker. Después, ejecute estos comandos en una terminal Bash (en Windows puede usar Git Bash):

```bash
git clone https://github.com/MRTangwin8/XueHang.git
cd XueHang
./deploy.sh
```

1. En el mismo ordenador, abra `http://localhost:8080`. Introduzca el código de instalación que aparece en la terminal.
2. Elija SQLite como base de datos. Pulse «Probar conexión» y luego «Siguiente».
3. Introduzca los datos del campus y elija la plantilla del centro. Si importa los datos de demostración, se usarán 4 campus predefinidos en lugar del que acaba de indicar.
4. Cree una cuenta de administrador. Marque «Importar datos de demostración» y pulse «Iniciar instalación».
5. Inicie sesión con la cuenta de administrador que acaba de crear.

Si el instalador indica que ya hay tablas, elija una base de datos vacía. No elija la opción de vaciar las tablas. Se eliminarían los datos existentes y no podría recuperarlos.

**Pruebe otros perfiles.** Los datos de demostración incluyen las siguientes cuentas con contraseñas aleatorias. Antes de usarlas, restablezca las contraseñas desde la cuenta de administrador.

| Acceso | Cuentas | Dónde restablecer la contraseña |
|---|---|---|
| Inicio del personal | Gestión académica `jw01`, asesor `sales01`, docente `t01`, secretaría `sw01` | En «Configuración del sistema → Cuentas y roles → Cuentas de empleados», pulse «Más → Restablecer contraseña». |
| Portal del estudiante `/portal` | `S2026001` a `S2026020` | En la ficha del estudiante, pulse «Más → Restablecer contraseña del portal». |

Por defecto, solo se puede acceder desde el ordenador donde se instaló el sistema. Para acceder desde un móvil u otro ordenador, siga la [guía de despliegue (en chino)](docs/部署指南.md). Para empezar a trabajar con datos reales, vuelva a instalar el sistema con una base de datos vacía. Deje sin marcar la opción de importar datos de demostración. Después, siga la [lista de comprobación del primer día (en inglés)](docs/快速上手.en.md#first-day-checklist).

## Datos y permisos

- **Dónde se guardan los datos**: los datos de gestión se guardan en la base de datos del centro. Los archivos subidos se almacenan en su servidor.
- **Quién puede ver los datos**: los permisos se asignan según el puesto. Cada persona puede tener acceso solo a sus propios datos, a los de su campus o a todos.
- **Quién hizo cada cambio**: los administradores pueden consultar el «Registro de actividad».
- **Cómo hacer una copia de seguridad**: si usa Docker, ejecute `./deploy.sh backup` fuera del horario de clases. El servicio se detiene brevemente durante la copia. Si usa una base de datos externa MySQL, MariaDB o PostgreSQL, haga una copia aparte de esa base.

Antes de enviar correos, indique el servidor de correo del centro (SMTP) en «Configuración del sistema».

## Documentación y ayuda

- Primeros pasos: [Guía de inicio (en inglés)](docs/快速上手.en.md) · [Guía de uso (en chino)](docs/使用指南.md) · [Descripción de funciones (en chino)](docs/功能介绍.md)
- Instalación y mantenimiento: [Despliegue (en chino)](docs/部署指南.md) · [Actualización (en chino)](docs/升级说明.md) · [Seguridad (en chino)](docs/安全说明.md)
- Problemas o sugerencias: [abra una incidencia](https://github.com/MRTangwin8/XueHang/issues). Indique la versión, el perfil utilizado, los pasos que siguió y el resultado que obtuvo.
- Ayuda con el despliegue: escriba a [mrtangwin8@gmail.com](mailto:mrtangwin8@gmail.com).

## Tecnologías y ejecución en local

| Componente | Tecnologías |
|---|---|
| Entorno de ejecución | Node.js 24 (recomendado) o una versión de la serie 22 a partir de 22.12; npm workspaces, TypeScript |
| Servidor `server/` | Fastify 5, Prisma 7, Zod 4 |
| Interfaz `web/` | Vue 3, Vite 8, Element Plus, Pinia, vue-i18n 11 |
| Base de datos | SQLite (por defecto), MySQL / MariaDB, PostgreSQL |

Desde la raíz del repositorio, ejecute `npm install`. Abra dos terminales y ejecute `npm run dev:server` en una y `npm run dev:web` en la otra. Abra `http://localhost:5173` y siga el asistente de instalación.

Antes de enviar código, consulte las [convenciones de desarrollo (en chino)](docs/开发约定.md) y las [convenciones de i18n (en chino)](docs/i18n约定.md).

## Licencia

XueHang es de código abierto y se distribuye bajo la [licencia Apache 2.0](LICENSE). Los avisos de derechos de autor figuran en [NOTICE](NOTICE). Para los componentes de terceros, consulte las [licencias de terceros (en chino)](docs/第三方许可.md).
