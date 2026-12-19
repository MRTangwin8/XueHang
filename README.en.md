# Xuehang · Teaching Management Platform

An open-source **CRM + teaching management system** for training institutions of all kinds: exam-prep schools, K-12 tutoring centers, language schools, and vocational or hobby training. One system covers lead follow-up, enrollment and payments, lesson scheduling, grades, and student services.

Differences between industries are handled by **industry presets**. Exam types, grade subjects, student profile fields, dropdown options, and teaching subjects can all be imported in one click and adjusted afterwards.

[简体中文](README.md) · [Features](docs/功能介绍.md) · [User guide](docs/使用指南.md) · [Deployment](docs/部署指南.md)

![Grade statistics](docs/screenshots/en-grades-stats.png)

## Highlights

- **Industry presets.** Four presets ship with the system: Japan exam-prep school, China K-12 tutoring center, language school, and a minimal general training center. Pick one during installation and re-import or switch at any time.
- **Grade management.** Create quizzes, monthly or mock exams, mid-terms, and finals from subject templates, then enter scores in a grid or paste them from Excel. Totals are calculated automatically (sum, average, or manual entry) and students are ranked. Each assessment shows per-subject averages, pass rates, and a score distribution, exports to Excel, and can be published to the student portal. Student pages include a trend chart.
- **Configurable exam records.** Student profiles can record any exam or certificate, with its own levels, full marks, subject scores, number of attempts, and fixed exam months. Examples: JLPT, EJU, IELTS (band average), TOEFL, Zhongkao, Gaokao, CET.
- **Configurable profile fields.** Show, hide, require, or rename each student profile field to match your institution, for example "Highest qualification" → "Grade".
- **From lead to enrolled student.** Customer follow-up, a shared lead pool, enrollment, packages, and payment and refund records connect end to end.
- **Unified room scheduling.** Group lessons, one-to-one (VIP) lessons, and other bookings share one timetable. Room, teacher, and student conflicts are detected, and batch scheduling works by date range and weekday.
- **Lesson-hour ledger.** One-to-one hours are tracked as total, confirmed, pending, and remaining. Students can confirm lessons themselves, and optional auto-confirmation runs after each lesson.
- **Student services.** Attendance, consultation and interview booking, document review, printing quotes, notices, and shared files.
- **Lesson homework.** Teachers assign homework from a lesson (attachments, due date, optional scoring). Students hand in text, photos, PDFs or recordings from the student portal. Teachers score and comment one by one, return annotated photos or send work back for a redo, and every version is kept. Reminders go out on demand and before the deadline, and a "To grade" page collects homework, quiz essays and documents.
- **Course content.** Each group class gets a unit per lesson with before-class, in-class and after-class sections holding files, video links, text, quizzes and homework. Units can be generated from lessons, published on a schedule and copied to another class. Teachers see who opened each material, and students read everything under "My courses". Homework scores can be sent to grade management.
- **Student alerts and learning overview.** The homeroom teacher is notified when a student misses classes in a row, has overdue homework or a low attendance rate. Excused absences, lessons without roll call and exempted homework are ignored, and the thresholds can be changed. Teachers mark alerts as acknowledged. One page per student shows 30 / 90-day attendance, homework, quiz trend, weak topics, remaining one-to-one hours and the next step agreed in the last consultation.
- **Student self check-in.** The teacher shows a code that changes every 30 seconds plus a QR code (full screen for a projector). Students type it or scan it in the student portal and the roll call fills in. Check-ins from the same device are flagged, check-in can be limited to the school network, and teacher changes are logged.
- **Question bank and online quizzes.** Single / multiple choice, true-false, ordering, fill-in and essay questions (graded by teachers), with shared reading or listening material. Import from an Excel template or the EJU Vocabulary Tool's JSON. Build quizzes from fixed questions or random draws, and limit how often listening audio can be played. Assign quizzes to classes or students in the student portal, where students also get a wrong-answer notebook and free practice; or share a public link for placement tests, with respondents optionally added as CRM leads. Objective questions are graded automatically, with Excel export and transfer into Grades. Item analysis shows difficulty, discrimination, option choices and KR-20 reliability, and flags questions with a likely wrong key or an overly attractive distractor.
- **Pay generated from lessons.** When a lesson is confirmed, a pay claim is created for the teacher from configurable rules (per hour, per lesson or per student-hour; fixed rate or the teacher's own rate × multiplier; stackable weekend, holiday and evening premiums), paid by scheduled time or by actual check-in / check-out time. Cancelled or corrected lessons are recalculated or adjusted automatically, adjustments can be approved in bulk by filter, and transport is paid once per teaching day.
- **Role-based access.** Permissions work together with own / campus / all data scopes, and each account can be given extra campuses to manage. Scheduling and grade permissions are fine-grained (group lessons are scheduled by the academic office by default; grades split into view, enter, publish, and manage). Payroll review scopes can be set per reviewer.
- **Student timetable.** The student portal shows group classes and one-to-one lessons together in a week / month calendar, with room, teacher, attendance and lesson notes; finished one-to-one lessons can be confirmed right there.
- **Two portals, eight languages, mobile ready.** Staff and students have separate portals, with responsive layouts and eight interface languages.
- **Read-only admin role.** A built-in role that can view everything but change nothing, for public demos or auditors.
- **Flexible deployment.** Ships with a Docker image and a one-command deploy script. Runs on SQLite, MySQL / MariaDB, or PostgreSQL, with a browser-based first-run installer. SMTP email covers notification emails and password recovery.

## Screenshots

| Room board | Grade entry |
|---|---|
| ![Room board](docs/screenshots/schedule-board.png) | ![Grade entry](docs/screenshots/grades-entry.png) |

| Student score trend | Configurable exam records |
|---|---|
| ![Student grades](docs/screenshots/student-grades.png) | ![Exam records](docs/screenshots/student-form.png) |

| Industry presets (Japanese UI) | Exam type settings |
|---|---|
| ![Presets](docs/screenshots/ja-settings-presets.png) | ![Exam types](docs/screenshots/settings-exams.png) |

| CRM | Student timetable (group + one-to-one) |
|---|---|
| ![CRM](docs/screenshots/crm-customers.png) | ![Timetable](docs/screenshots/portal-timetable.png) |

| Timetable (group classes + one-to-one) | Admin search (Ctrl+K) |
|---|---|
| ![Timetable](docs/screenshots/timetable.png) | ![Search](docs/screenshots/global-search.png) |

| Print / wage currency: JPY, CNY or custom text | Managed campuses |
|---|---|
| ![Currency](docs/screenshots/rules-currency.png) | ![Managed campuses](docs/screenshots/user-managed-campuses.png) |

<p align="center">
  <img src="docs/screenshots/mobile-portal-timetable.png" alt="Mobile: my timetable" width="260" />
  &nbsp;&nbsp;
  <img src="docs/screenshots/mobile-portal-grades.png" alt="Mobile: my grades" width="260" />
  &nbsp;&nbsp;
  <img src="docs/screenshots/mobile-board.png" alt="Mobile: room board" width="260" />
</p>

## Modules

| Module | Main functions |
|---|---|
| Information center | Recent notices and files, role-dependent tasks, today's lessons and consultations, personal and staff daily reports |
| CRM | My customers, shared pool, all customers, follow-ups, channels, partner organizations, reports, rankings |
| Students | Enrollment, own/all students, profiles, exams & certificates, admissions, **grade management**, orders, payments, refunds, courses and packages |
| Academic administration | Room board, timetable, monthly schedule, batch scheduling, one-to-one packages, group classes, rooms |
| Teacher center | School notices, my schedule, assigned students, lesson records, downloads, wage claims |
| Teaching services | Attendance, consultation and interview bookings and records, document review, printing, notices, shared files |
| Lesson homework | Assign from a lesson or class, submissions and roster, grading and redo requests, reminders, "To grade" page, send scores to grades |
| Course content | Units per lesson (before / in / after class), generate from lessons, scheduled and batch publishing, view records and reminders, copy to another class |
| Alerts and check-in | Alerts for absences in a row, overdue homework and low attendance with acknowledgement, student learning overview, student self check-in (code / QR, projector view, same-device flag, school IP limit), roll call change log |
| Individual quiz settings | Extend deadlines, allow extra attempts or grant more time for individual students |
| Course learning | Instant feedback on practice questions, catch-up materials for absences, scheduled class announcements and bilingual progress reports |
| Gradebooks | Weight quizzes, homework, exams, attendance and manual scores by category; excuse items, log adjustments and publish grades |
| Academic terms (off by default) | Course catalog, timetables, enrollment, waitlists and lotteries, course grades, GPA, graduation requirements and official transcripts in Chinese, Japanese or English |
| Student applications | Configurable forms, attachments, one or two review steps, revisions and downloadable results, independent of academic terms |
| Surveys and teaching evaluations | Anonymous or named responses, class evaluations, reminders, teacher summaries and public surveys with opt-in CRM leads |
| HR | Wage claim review, per-person summaries, Excel export, reviewer scopes |
| System settings | Site branding and texts, business rules and dropdowns, **grades & profile settings** (presets / exam types / grade templates / profile fields), email, staff accounts, roles, campuses, subjects, audit log |
| Student portal | Home, **my timetable** (group + one-to-one, week / month), **my courses**, homework, class check-in, quizzes, **my grades**, lesson hours, bookings, document review, printing, notices, downloads |

## Industry presets

| Preset | Exams & certificates | Grade templates | Profile adjustments |
|---|---|---|---|
| Japan exam-prep school (default) | JLPT, EJU (3 sittings, 8 subjects), TOEFL, TOEIC, IELTS | EJU humanities / sciences mock, JLPT mock, single-subject quiz | Full admissions profile |
| China K-12 tutoring center | Zhongkao, Gaokao, Cambridge English, competitions | Primary 3 subjects, junior high 5 subjects, senior high (sciences / humanities) | "Grade" and "Current school" fields; visa and arrival fields hidden |
| Language school | IELTS (band average), TOEFL, TOEIC, CET-4/6, JLPT with sections | IELTS / TOEFL / TOEIC / JLPT mocks | "English name", course track, learning goal |
| General training center (minimal) | Certificates / level exams | Theory + practical, single-subject quiz | Lean profile |

Importing never deletes data. Exam types already used by student records are kept but hidden, existing dropdown options are kept but hidden, and teaching subjects are only ever added.

## Tech stack

Node.js 22+ (24 recommended), npm workspaces, TypeScript · Fastify 5, Prisma 7, Zod 4, JWT, bcrypt, Nodemailer · SQLite / MySQL / MariaDB / PostgreSQL · Vue 3, Vite 8, Element Plus, Pinia, vue-i18n 11 · ExcelJS.

## Quick start

**Docker, one command (recommended):**

```bash
git clone https://github.com/MRTangwin8/XueHang.git
```

```bash
cd XueHang && ./deploy.sh
```

The script builds the image, starts the service, and prints the install code. By default the container listens only on `127.0.0.1:8080`, and you put Nginx or IIS in front of it as a reverse proxy with HTTPS; then finish the setup wizard in your browser. For a quick trial without a proxy, run `DIRECT=1 ./deploy.sh` and open `http://server-ip:8080`. The image contains no database server: SQLite is the default, or enter an existing MySQL / PostgreSQL in the wizard. All data lives in `./data`. See the [deployment guide](docs/部署指南.md) for Nginx / IIS configuration, backups, upgrades, and setting up a read-only demo site.

**From source:**

```bash
npm install
npm run dev:server   # terminal 1: backend (install mode when no database is configured)
npm run dev:web      # terminal 2: frontend
```

If `DATABASE_URL` is not set, the backend starts in install mode. Open `http://localhost:5173` and enter the install code, which is printed in the console and also saved to `server/.install-token`. The wizard then walks you through choosing a database, setting up the site and campus, picking an **industry preset**, and creating the administrator. For production, build the frontend (`cd web && npm run build`) and serve it behind a reverse proxy such as Nginx; see the [deployment guide](docs/部署指南.md).

**Local development with demo data:** copy `server/.env.example` to `server/.env`, set a random `JWT_SECRET`, then:

```bash
npm run db:generate -w server
cd server && npx prisma db push && npm run db:seed && cd ..
```

```bash
npm run dev:server
```

```bash
npm run dev:web
```

Staff portal: `http://localhost:5173/`; student portal: `http://localhost:5173/portal`. Demo logins are `admin` / `admin123`, staff `jw01`, `sales01`, `t01`–`t04`, `sw01` / `123456`, and students `S2026001`–`S2026006` / `123456`. These accounts exist only in the local demo database.

## Languages

Simplified Chinese, English, Japanese, French, Spanish, Russian, Portuguese (Brazil), and German. Built-in preset names (exams, subjects, options) are translated. Names you type yourself and other business content are not.

## Security

Passwords are hashed, failed logins are rate-limited, and JWT authentication is used. Every API checks permissions, uploads are validated by type and file signature, uploaded files require login to access, and operations are logged. Before going live, read the [security notes](docs/安全说明.md).

## License

[Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for copyright and third-party notes.

## Feedback & support

- Feature requests and bug reports: please [open an issue](https://github.com/MRTangwin8/XueHang/issues).
- Deployment help: email [mrtangwin8@gmail.com](mailto:mrtangwin8@gmail.com).
