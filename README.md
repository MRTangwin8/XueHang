[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · [Español](README.es.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

# XueHang · Teaching Management Platform

Open-source CRM and teaching management for Japanese language schools, exam prep centers, K–12 tutoring and vocational training. Staff can follow a student from first inquiry to published grades. Students can check schedules, submit homework and file requests on their phones.

Japanese exam prep (default), Chinese K–12 tutoring, language training and a minimal general preset. Customize exams, certificates, subjects, profile fields and dropdowns. Reimporting preserves existing data. Import the subjects taught in one click and edit them later.

Guides in Chinese: [Features](docs/功能介绍.md) · [User guide](docs/使用指南.md) · [Deployment](docs/部署指南.md)

![Dashboard](docs/screenshots/en/dashboard.png)

## Highlights

The following features are off by default. Turn them on individually under Business rules: **Enable term-based academic affairs** · **Enable residence management** · **Track part-time work hours** · **Enable invoices and receipts** · **Enable guardian briefings**. Turn on LINE notifications under LINE notification settings.

- **Industry presets.** Choose from 10 presets at installation: exam prep for study in Japan, Japanese language schools, universities and vocational colleges, K-12 tutoring in Japan or China, language schools, study in Europe and North America, art and music schools, vocational training and certification, and a minimal general preset. You can re-import a preset at any time and turn on recommended features such as residence management or term-based academic affairs during import.
- **Grade management.** Create quizzes, monthly or mock exams, mid-terms, and finals from subject templates, then enter scores in a grid or paste them from Excel. Totals are calculated automatically (sum, average, or manual entry) and students are ranked. Each assessment shows per-subject averages, pass rates, and a score distribution, exports to Excel, and can be published to the student portal. Student pages include a trend chart.
- **Configurable exam records.** Student profiles can record any exam or certificate, with its own levels, full marks, subject scores, number of attempts, and fixed exam months. Examples: JLPT, EJU, IELTS (band average), TOEFL, Zhongkao, Gaokao, CET.
- **Configurable profile fields.** Show, hide, require, or rename each student profile field to match your institution, for example "Highest qualification" → "Grade".
- **From lead to enrolled student.** Customer follow-up, a shared lead pool, enrollment, packages, and payment and refund records connect end to end.
- **Unified room scheduling.** Group lessons, one-to-one (VIP) lessons, and other bookings share one timetable. Room, teacher, and student conflicts are detected, and lessons can repeat weekly or every few weeks while skipping holidays.
- **Change notices and calendar subscription.** Students and teachers are notified when lessons are added, moved, or cancelled, with related changes combined into one message. Timetables can be added to Google, Outlook, or Apple Calendar.
- **Lesson-hour ledger.** One-to-one hours are tracked as total, confirmed, pending, and remaining. Students can confirm lessons themselves, and optional auto-confirmation runs after each lesson.
- **Student services.** Attendance, consultation and interview booking, document review, printing quotes, notices, and shared files.
- **Lesson homework.** Teachers assign homework from a lesson (attachments, due date, optional scoring). Students hand in text, photos, PDFs or recordings from the student portal. Teachers score and comment one by one, return annotated photos or send work back for a redo, and every version is kept. Reminders go out on demand and before the deadline, and a "To grade" page collects homework, quiz essays and documents.
- **Course content.** Each group class gets a unit per lesson with before-class, in-class and after-class sections holding files, video links, text, quizzes and homework. Units can be generated from lessons, published on a schedule and copied to another class. Teachers see who opened each material, and students read everything under "My courses". Homework scores can be sent to grade management.
- **Student alerts and learning overview.** The homeroom teacher is notified when a student misses classes in a row, has overdue homework or a low attendance rate. Excused absences, lessons without roll call and exempted homework are ignored, and the thresholds can be changed. Teachers mark alerts as acknowledged. One page per student shows 30 / 90-day attendance, homework, quiz trend, weak topics, remaining one-to-one hours and the next step agreed in the last consultation.
- **Student self check-in.** The teacher shows a code that changes every 30 seconds plus a QR code (full screen for a projector). Students type it or scan it in the student portal and the roll call fills in. Check-ins from the same device are flagged, check-in can be limited to the school network, and teacher changes are logged.
- **Question bank and online quizzes.** Single / multiple choice, true-false, ordering, fill-in and essay questions (graded by teachers), with shared reading or listening material. Import from an Excel template or the EJU Vocabulary Tool's JSON. Build quizzes from fixed questions or random draws, and limit how often listening audio can be played. Assign quizzes to classes or students in the student portal, where students also get a wrong-answer notebook and free practice; or share a public link for placement tests, with respondents optionally added as CRM leads. Objective questions are graded automatically, with Excel export and transfer into Grades. Item analysis shows difficulty, discrimination, option choices and KR-20 reliability, and flags questions with a likely wrong key or an overly attractive distractor.
- **Pay generated from lessons.** When a lesson is confirmed, a pay claim is created for the teacher from configurable rules (per hour, per lesson or per student-hour; fixed rate or the teacher's own rate × multiplier; stackable weekend, holiday and evening premiums), paid by scheduled time or by actual check-in / check-out time. Cancelled or corrected lessons are recalculated or adjusted automatically, adjustments can be approved in bulk by filter, and transport is paid once per teaching day.
- **Role-based access.** Permissions work together with own / campus / all data scopes, and each account can be given extra campuses to manage. Scheduling and grade permissions are fine-grained (group lessons are scheduled by the academic office by default; grades split into view, enter, publish, and manage). Payroll review scopes can be set per reviewer. **Read-only admin role.** A built-in role that can view everything but change nothing, for public demos or auditors.
- **Student timetable.** The student portal shows group classes and one-to-one lessons together in a week / month calendar, with room, teacher, attendance and lesson notes; finished one-to-one lessons can be confirmed right there.
- **Two portals, eight languages, mobile ready.** Staff and students have separate portals, with responsive layouts and eight interface languages.
- **Flexible deployment.** Ships with a Docker image and a one-command deploy script. Runs on SQLite, MySQL / MariaDB, or PostgreSQL, with a browser-based first-run installer. SMTP email covers notification emails and password recovery.
- **From inquiry to renewal** — The admissions board groups leads by stage. Use the follow-up calendar to plan calls, book trial lessons and record feedback. After enrollment, track remaining one-to-one hours, renewals, installments and overdue balances.
- **Coursework and missed lessons** — Teachers organize materials, homework and quizzes into units and schedule class announcements. A catch-up pack brings together published content, assignments and recording links for absent students. Completing it leaves attendance unchanged.
- **Practice with immediate feedback** — Students check objective questions one at a time and see explanations. Checked answers are locked. Practice does not count toward the gradebook. For graded quizzes, adjust time or attempts per student and analyze difficulty, discrimination and answer choices.
- **Gradebook and bilingual learning reports** — Weight quizzes, homework, exams, attendance and manual entries by category. Overrides require a reason. Teachers can publish reports for a selected period in one or two languages for students to read.
- **Term-based academic affairs** — Set up terms, periods, timetables and syllabi. Offer first-come or lottery registration with waiting lists. Once academic staff confirm grades submitted by teachers, review GPA and graduation credits and issue transcripts in Chinese, Japanese or English.
- **Student requests** — Custom forms and attachments, one or two approval steps, returns for corrections and downloadable results. Works without term-based academic affairs.
- **Applications to Japanese institutions** — Track choices by school and admissions round, check documents and deadlines, and record entrance exam and interview feedback. Count successful applicants separately from offers. Students have read-only access to their own progress.
- **Bulk import** — Import leads, basic student records and draft term grades from Excel.
- **Residence management for Japanese language schools** — Check status of residence, expiration dates and permission for activities outside that status in Residence overview. Receive staged expiry reminders, calculate attendance by instructional unit, follow up on sustained low attendance and export three Japanese–Chinese Excel reports.
- **Invoices and receipts** — Issue invoices in bulk by order, installment or class, and a receipt for each payment. Print in Japanese, Chinese or English and customize the addressee, seal, bank details and tax display. Students get automatic reminders before installments are due and again if they miss a payment.
- **Part-time work hours** — Students log their shifts across all jobs. Teachers get alerts if the combined total exceeds 28 hours in any 7 consecutive days or 8 hours in a day during an extended break, or if the student has no valid work permit.
- **LINE notifications** — Staff and students who link their LINE accounts also receive in-app notifications on LINE. For grades, tuition and other sensitive topics, LINE messages show only the category and a sign-in link.
- **Instructional hours** — Review teaching units by class for each academic year, week or month. Spot gaps in the timetable early by comparing totals with the standard for accredited Japanese language schools: 760 teaching units and 35 teaching weeks per year.
- **Guardian briefing** — Register up to three guardians per student. Email time-limited, read-only links without creating accounts. Monthly emails and shared views respect privacy settings. Schools decide whether minors can opt out.

## Screenshots

| Room bookings | Week view |
|---|---|
| ![Room bookings](docs/screenshots/en/schedule-board.png) | ![Week view](docs/screenshots/en/schedule-week.png) |

| Grade entry | Statistics |
|---|---|
| ![Grade entry](docs/screenshots/en/grades-entry.png) | ![Statistics](docs/screenshots/en/grades-stats.png) |

| Grade trends | Exams and certificates |
|---|---|
| ![Grade trends](docs/screenshots/en/student-grades.png) | ![Exams and certificates](docs/screenshots/en/student-form.png) |

| Industry presets | Exam types |
|---|---|
| ![Industry presets](docs/screenshots/en/settings-presets.png) | ![Exam types](docs/screenshots/en/settings-exams.png) |

| Leads | CRM reports |
|---|---|
| ![Leads](docs/screenshots/en/crm-customers.png) | ![CRM reports](docs/screenshots/en/crm-stats.png) |

| Student profile | Orders |
|---|---|
| ![Student profile](docs/screenshots/en/student-detail.png) | ![Orders](docs/screenshots/en/orders.png) |

| My timetable | Student home |
|---|---|
| ![My timetable](docs/screenshots/en/portal-timetable.png) | ![Student home](docs/screenshots/en/portal-home.png) |

| Timetable | Global search |
|---|---|
| ![Timetable](docs/screenshots/en/timetable.png) | ![Global search](docs/screenshots/en/global-search.png) |

| Currency | Managed campuses |
|---|---|
| ![Currency](docs/screenshots/en/rules-currency.png) | ![Managed campuses](docs/screenshots/en/user-managed-campuses.png) |

| English interface | Japanese interface |
|---|---|
| ![English interface](docs/screenshots/en-grades-stats.png) | ![Japanese interface](docs/screenshots/ja-settings-presets.png) |

<p align="center">
  <img src="docs/screenshots/en/mobile-portal-timetable.png" alt="Mobile timetable" width="260" />
  <img src="docs/screenshots/en/mobile-portal-grades.png" alt="Mobile grades" width="260" />
  <img src="docs/screenshots/en/mobile-board.png" alt="Mobile room bookings" width="260" />
</p>

| Quiz player | Pay rules |
|---|---|
| ![Quiz player](docs/screenshots/en/quiz-player.png) | ![Pay rules](docs/screenshots/en/wage-rules.png) |

| Submissions | Marking |
|---|---|
| ![Submissions](docs/screenshots/en/hw-detail.png) | ![Marking](docs/screenshots/en/hw-grade.png) |

| Course content | My courses |
|---|---|
| ![Course content](docs/screenshots/en/course-space.png) | ![My courses](docs/screenshots/en/portal-course.png) |

| Student alerts | Self check-in |
|---|---|
| ![Student alerts](docs/screenshots/en/alerts.png) | ![Self check-in](docs/screenshots/en/checkin-dialog.png) |

## Feature overview

| Module | Features |
|---|---|
| Information center | Recent notices and files, role-dependent tasks, today's lessons and consultations, personal and staff daily reports |
| CRM | My customers, shared pool, all customers, follow-ups, channels, partner organizations, reports, rankings |
| Students | Enrollment, own/all students, profiles, exams & certificates, admissions, **grade management**, orders, payments, refunds, courses and packages |
| Academic administration | Room board, timetable, monthly schedule, repeating lessons, one-to-one packages, group classes, rooms |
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
| Operations | Admissions pipeline, follow-up calendar, trial bookings and feedback, low VIP hours, renewals, installments, arrears and totals by currency |
| Applications to Japanese institutions | Schools, rounds, preferences, documents, deadlines, tests, interviews, offers and successful applicants; read-only student view |
| Bulk import | Import leads, basic student profiles and draft term grades from Excel |
| Residence management (off by default) | Status history, expiry alerts, attendance by instructional unit, unmarked lessons listed separately, advising tasks and three Chinese–Japanese Excel reports |
| Invoices and receipts (off by default) | Bulk invoicing, receipts, reissuing and voiding, document register, printing in Japanese, Chinese or English, installment reminders and student portal access |
| Part-time work hours and instructional hours | Shift logs, alerts for the 28-hour limit and daily limits during extended breaks, monthly reports, Excel export and teaching unit checks by class |
| LINE notifications (off by default) | Personal LINE account linking, delivery by category, quota usage, error status and test messages |
| Guardian briefings (off by default) | Contacts, temporary read-only links by email, monthly briefings, privacy preferences and sharing rules for minors |
| HR | Wage claim review, per-person summaries, Excel export, reviewer scopes |
| System settings | Site branding and texts, business rules and dropdowns, **grades & profile settings** (presets / exam types / grade templates / profile fields), email, staff accounts, roles, campuses, subjects, audit log |
| Student portal | Home, **my timetable** (group + one-to-one, week / month), **my courses**, homework, class check-in, quizzes, **my grades**, lesson hours, bookings, document review, printing, notices, downloads |

Menus and actions depend on permissions. Rules and limitations — Guides in Chinese: [Features](docs/功能介绍.md)

## Industry presets

| Preset | Exams & certificates | Grade templates | Profile adjustments |
|---|---|---|---|
| Japan exam-prep school (default) | JLPT, EJU (3 sittings, 8 subjects), TOEFL, TOEIC, IELTS | EJU humanities / sciences mock, JLPT mock, single-subject quiz | Full admissions profile |
| Japanese language school | JLPT by section, EJU, J.TEST, NAT-TEST, BJT, JFT-Basic | Midterms and finals in 6 subjects, placement test, JLPT and EJU mocks, single-subject quiz | Adds class level and admissions / employment outcomes. Recommended: admissions, residence management, part-time work hours and invoicing |
| University / vocational college | JLPT, EJU, TOEIC | Coursework + final exam, theory + practical, single-subject quiz | “Enrollment type” replaces “Subject category”; adds post-graduation destination. Recommended: term-based academic affairs, residence management and invoicing |
| K-12 tutoring center (Japan) | Junior high and senior high entrance exams, Common Test for University Admissions, EIKEN, Kanji Kentei, Suken | Primary: 4 subjects; junior high: 5 subjects; senior high mock, single-subject quiz | Uses Japanese grade levels and hides visa and arrival details. Recommended: guardian briefings and invoicing |
| China K-12 tutoring center | Zhongkao, Gaokao (Chinese, math, foreign language, physics, chemistry, biology, politics, history and geography), Cambridge English, competitions | Primary Chinese, math and English, junior high 5 subjects, senior high (sciences / humanities), single-subject quiz | "Grade" and "Current school" fields; visa and arrival fields hidden |
| Language school | IELTS (band average), TOEFL (120-point scale and the 1–6 scale introduced in 2026), TOEIC, CET-4/6, JLPT by section | IELTS / TOEFL / TOEIC / JLPT mocks, single-subject quiz | “English name” replaces “Romanized name”; adds course track and learning goal |
| Study in Europe & North America | SAT, ACT, IB, A-Level, AP, GRE, GMAT, IELTS, TOEFL, Duolingo English Test, PTE Academic | SAT, IELTS and TOEFL mocks, single-subject quiz | “English name” replaces “Romanized name”; document types match study abroad applications. Recommended: invoicing |
| Art & music school | Practical art exam, practical music exam, joint art entrance exam, graded music exam, competitions & exhibitions | Studio art, practical musicianship, portfolio review, single-subject quiz | Adds course track and hides visa and arrival details. Recommended: invoicing |
| Vocational training & certification | Nissho Bookkeeping, IT Passport, Fundamental Information Technology Engineer Examination, Specified Skilled Worker (SSW) Skills Test, JFT-Basic, JLPT, TOEIC | Theory + practical, Nissho Bookkeeping Grade 2 and Grade 3 mocks, single-subject quiz | Adds course track and learning goal. Recommended: invoicing |
| General training center (minimal) | Certificates / level exams | Theory + practical, single-subject quiz | Lean profile |

Importing a preset never deletes data. Exam types with recorded scores keep their settings. Only those missing from the new preset are hidden. Previous dropdown options are retained but hidden, and new teaching subjects are added without changing existing ones.

## Languages

Simplified Chinese (`zh-CN`) · English (`en`) · Japanese (`ja`) · French (`fr`) · Spanish (`es`) · Russian (`ru`) · Brazilian Portuguese (`pt`) · German (`de`)

Select a language in the switcher. The browser remembers your choice. Preset exams, subjects and options are translated; custom labels, names and notices are not.

## Technology

| Technology layer | Technology |
|---|---|
| Runtime | Node.js 22+ · npm workspaces · TypeScript |
| Server `server/` | Fastify 5 · Prisma 7 (multi-file schema and driver adapters) · Zod 4 · JWT · bcrypt · Nodemailer |
| Database | SQLite · MySQL / MariaDB · PostgreSQL |
| Frontend `web/` | Vue 3 · Vite 8 · Element Plus · Pinia · Vue Router · vue-i18n 11 |
| Export | ExcelJS |

## Quick start

### One-command Docker deployment (recommended)

```bash
git clone https://github.com/MRTangwin8/XueHang.git
```

```bash
cd XueHang && ./deploy.sh
```

The service listens locally on port 8080 by default. Configure an HTTPS reverse proxy with Nginx or IIS. Open the site, enter the setup code printed in the terminal, select a database and preset, and create an administrator. SQLite is the default. You can connect an existing MySQL, MariaDB or PostgreSQL server. Persistent files live in `./data`.

The script builds the image, starts the service and prints the setup code. For a quick trial: — `DIRECT=1 ./deploy.sh` → `http://server-ip:8080`.

Back up external databases separately. Proxy setup, upgrades, backups, read-only demos and deployment without Docker — Guides in Chinese: [Deployment](docs/部署指南.md)

### Run from source

```bash
npm install
npm run dev:server
```

```bash
npm run dev:web
```

Node.js 24 is recommended. Run the commands from the repository root in separate terminals for the server and web app. Without `DATABASE_URL`, open `http://localhost:5173/` and enter the code from the terminal or `server/.install-token`. Students use `/portal`. For production, build first with `cd web && npm run build`.

The wizard sets up the database, site, campus, preset and administrator, then starts the application in the same process. Use a reverse proxy in production. Guides in Chinese: [Deployment](docs/部署指南.md)

### Local development and demo

For an isolated local demo, copy `server/.env.example` to `server/.env`, keep the development SQLite URL and set a random `JWT_SECRET`.

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Initialize the demo database from the repository root:

```bash
npm run db:generate -w server
cd server && npx prisma db push && npm run db:seed && cd ..
```

Start each service in a separate terminal:

```bash
npm run dev:server
```

```bash
npm run dev:web
```

Staff: `http://localhost:5173/` · Students: `http://localhost:5173/portal`

### Demo accounts

| Role | Login | Password |
|---|---|---|
| Super administrator | `admin` | `admin123` |
| Academic affairs | `jw01` | `123456` |
| Sales | `sales01` | `123456` |
| Teacher | `t01`–`t04` | `123456` |
| Office staff | `sw01` | `123456` |
| Read-only administrator (demo) | `demo` | `demo123456` |
| Student portal | `S2026001`–`S2026006` | `123456` |

These accounts exist only in the local demo database created by `npm run db:seed`. The setup wizard locks them when importing demo data. An administrator must unlock them and reset their passwords.

## Documentation

Guides in Chinese:

| Document | Contents |
|---|---|
| [Features](docs/功能介绍.md) | Features, business rules and limitations |
| [User guide](docs/使用指南.md) | Workflows for administrators, academic staff, sales, teachers, office staff and students |
| [Deployment](docs/部署指南.md) | Setup, databases, builds, proxies, backups and launch checks |
| [Upgrade notes](docs/升级说明.md) | Per-version upgrade steps, post-upgrade checks, rollback and reusing an existing database |
| [Security](docs/安全说明.md) | Safeguards, known issues and launch checklist |
| [Third-party licenses](docs/第三方许可.md) | Dependency license audit |
| [Development guidelines](docs/开发约定.md) · [Localization guidelines](docs/i18n约定.md) | Directory structure, APIs and localization |

## Security and backups

Passwords are hashed and failed logins rate-limited. APIs check JWTs and permissions. Uploads are checked by type and file signature, require login to access and are covered by activity logging. Use HTTPS and a strong random `JWT_SECRET`, disable demo accounts and back up the database and uploads. Configure SMTP for email alerts, guardian links and password resets. Guardian links also require the public site URL (`siteUrl`). Before launch — Guides in Chinese: [Security](docs/安全说明.md)

## License

[Apache License 2.0](LICENSE) · Copyright and third-party notices: [NOTICE](NOTICE)

## Feedback and support

- Feature requests and bug reports: [GitHub Issues](https://github.com/MRTangwin8/XueHang/issues)
- Deployment help: [mrtangwin8@gmail.com](mailto:mrtangwin8@gmail.com)
