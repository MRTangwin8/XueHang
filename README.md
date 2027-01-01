[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · [Español](README.es.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

# Xuehang · School management platform

Xuehang is an open source system for admissions and school management. It supports tutoring, language courses and advising for students applying to schools at home or abroad. It also serves Japanese language schools, universities and vocational colleges. Advisors record inquiries and trial lessons. At enrollment, they can convert a customer into a student. Academic staff, teachers and finance staff then use the same student record, with access based on their roles. The current version is v1.8.3.

- **No license fees:** Schools pay no software license fees for their own use.
- **Presets for different schools:** Choose one of 10 industry presets during installation. Each preset includes exam types, grade templates and student profile fields. You can change them later.
- **Phones and computers:** The interface is available in 8 languages.
- **Keep existing student IDs:** Use [Import current students](docs/快速上手.en.md#existing-student-rosters) to bring in your Excel roster without changing student IDs.

**[Open the live demo](https://xuehangcrm-test.amiya.fun/)**. Pick a role, such as student, teacher or academic staff, and you’re in. There’s nothing to sign up for. You get your own copy of the data, so feel free to change anything. It’s deleted after 15 minutes of inactivity, or 2 hours at most. The demo data is in Chinese, but you can switch the interface to any of the 8 languages. Please don’t enter real personal information.

[Try it out](#try-it-out) · [Find your school type](#how-different-schools-use-xuehang) · [Get started by role](docs/快速上手.en.md)

The screenshots use Chinese demo data for people’s names and class names.

![Home shows overdue orders, student alerts, grades awaiting review and pay claims](docs/screenshots/en/start-office.png)

## With and without a management system

Many schools run on chat groups, Excel and paper rosters. Here’s how the same tasks compare:

| | Without a management system | With Xuehang |
|---|---|---|
| **Following up on inquiries** | Conversations sit in each advisor’s own chat app. When someone else takes over, they start from scratch. | Follow-ups are saved in the customer’s record. After a handoff, the new advisor can read them all. |
| **Changing a lesson** | You check whether the room and teacher are free, edit the Excel timetable, then message people one by one. | Xuehang warns you if a room, teacher or student is already booked. Once you save, everyone’s timetable is up to date. You can also send an in-app notification. |
| **One-on-one lesson hours** | You cross off each lesson by hand. When a student asks what’s left, you dig through the records. It’s easy to miss when hours run low. | Hours are reserved when a lesson is booked and deducted once it’s confirmed. Students can check their balance on their phones, and you get a list of those running low. |
| **Group class attendance** | You mark a paper list and type it into Excel at month-end. Lessons with missing marks are hard to spot. | Teachers take attendance on their phones. Attendance rates are calculated automatically, and lessons with missing marks are listed. |
| **Collecting homework** | Homework gets buried in a group chat. To see who hasn’t handed it in, you scroll back through the messages. | Students submit homework on their phones, and teachers grade it in one place. You can see who hasn’t submitted. Students get a reminder before the deadline. |
| **Noticing students who fall behind** | Repeated absences or missing homework often go unnoticed until month-end, or until a parent asks. | Xuehang alerts the teacher responsible when a student misses several lessons in a row, keeps missing homework or has low attendance. |
| **Collecting tuition** | You compare bank statements with spreadsheets to find out who hasn’t paid, then message them one by one. | Once installments are set up, you can see who owes how much and how many days overdue they are. Turn on tuition documents and let students view them, and they also get a reminder before the due date. |
| **Working out teachers’ pay** | You count lessons in the timetable at month-end. | Set your pay rules and turn on automatic pay claims. Each confirmed lesson then creates a claim, ready to review at month-end. |

![Week shows group classes and one-on-one lessons by time, with filters for teacher, class and room](docs/screenshots/en/start-week.png)

## How different schools use Xuehang

Each section below describes an industry preset available during installation. Go straight to the one that fits your school.

### K-12 tutoring center (China)

- Student profiles include grade level, current school, guardian and parent phone number. You can specify tutoring in all subjects or a single subject, enrichment classes or competition preparation.
- Teachers enter monthly, midterm and final exam scores. Xuehang calculates averages, pass rates and rankings. The school decides whether students can see their rank.
- Record Zhongkao and Gaokao scores by subject alongside regular grades in the same student record.

### K-12 tutoring center (Japan)

- The preset includes junior high and high school entrance exams and the Common Test for University Admissions. You can also record EIKEN, Kanji Kentei and Suken results.
- Grade templates cover four subjects in elementary school, five in junior high and mock exams in high school.
- Enable **Guardian briefing**, enter the parents’ email addresses and select **Send viewing link**. Parents can use the link without an account to see the attendance records and published school exam results shared with them.

### Language school

- The preset includes IELTS, TOEFL, TOEIC, CET-4, CET-6 and JLPT. You can also offer courses in Korean, French, German, Spanish and other languages.
- The student record shows every score, from the initial placement test to full-length mock exams. For IELTS mock exams, enter scores for listening, speaking, reading and writing. Xuehang calculates the average.
- Teachers can write questions and put together tests. Students can take them on their phones. Xuehang automatically grades questions with fixed answers.

### Study in Europe & North America

- The preset includes the SAT, ACT, A levels, IB, AP, GRE and GMAT, as well as language tests such as IELTS and TOEFL.
- Students submit personal statements and supplemental essays online. Teachers send back revisions and comments.
- Track target schools, application materials and deadlines together.

### Japan exam-prep school

- The preset includes EJU mock exam templates for the humanities and sciences. By default, you can record scores by subject for up to three official EJU sittings per student.
- Keep each student’s school choices, application deadlines and admission decisions together.
- Teachers can review statements of purpose online. Students can book practice interviews online.

### Japanese language school

- Track admission documents and Certificate of Eligibility (COE, 在留資格認定証明書) applications by intake term. The applicant list shows who still needs to submit documents and who needs to make corrections.
- Xuehang adds up each student’s hours across all part-time jobs. It alerts you when the total exceeds the limit or the student’s period of stay is about to expire.
- Once you confirm monthly attendance rates, the figures stay the same even if a student changes classes later.
- Xuehang only tracks the progress of each application. **It can’t file applications with the immigration authorities on your school’s behalf.**

### University / vocational college

- Students can get places on a first-come, first-served basis or by lottery. Academic staff can also assign places. When a first-come, first-served course fills up, students can join a waitlist. If someone drops the course, the place goes to the first student on the waitlist who still meets the registration requirements.
- Once academic staff confirm course grades, Xuehang totals the credits and calculates the GPA. Staff use these figures to issue transcripts and check graduation eligibility.
- Record changes in enrollment status, including leaves of absence, returns and withdrawals. You can also issue certificates of enrollment and graduation.

### Art & music school

- Record practical exams, graded music exams, competitions and exhibitions.
- Score portfolios separately for creativity, technique, finish and expression. You can change these criteria.

### Vocational training & certification

- Record results for Nissho Bookkeeping, IT Passport, the Fundamental Information Technology Engineer Examination and the Specified Skilled Worker (SSW) Skills Test.
- For in-house assessments, you can score theory and practical skills separately.

If none of these presets fits, choose **General training center (minimal)**. Start with a few fields and add your own. The features above are available to all school types. You can turn them on in **Settings** after installation.

## Features at a glance

| Area | What you can do |
|---|---|
| Recruitment and enrollment | Check for duplicate customers, get follow-up reminders, book trial lessons, hand off customers, manage packages, installments and renewals |
| Scheduling and teaching | Schedule group classes, book one-on-one lessons, check for conflicts, take attendance, assign homework, give quizzes and send lesson materials to absent students |
| Applications and exams | Track target schools, review application essays, book interviews, manage school exams and record external exam results |
| Japanese language school administration | Track admission documents, COE applications, residence expiration dates and part-time work hours, and confirm attendance rates |
| Student records and credits | Manage course registration, waitlists and lotteries, issue transcripts, check graduation eligibility and issue certificates |
| Finance and HR | Record payments and refunds, issue invoices (請求書) and receipts (領収書), set pay rules and review pay claims |
| Notifications and family communication | Send in-app notifications and email reminders, share progress reports and give parents summaries of attendance and grades |

For details, see the [feature overview (Chinese)](docs/功能介绍.md).

## Screenshots

Expand a section to see the screenshots. They use demo data.

<details>
<summary>Academic staff: Find a free room and schedule a lesson</summary>

Check each room’s bookings for the day. Click an empty slot to schedule a lesson.

![Room availability and bookings for one day, with each room’s capacity on the left](docs/screenshots/en/start-rooms.png)

</details>

<details>
<summary>Teachers and students: Use Xuehang on a phone</summary>

Teachers can check their schedules, take attendance and grade assignments. Students can find their classroom, check in and submit homework.

<img src="docs/screenshots/en/start-teacher.png" alt="A teacher’s mobile home page shows the lesson in progress, attendance recorded for an earlier lesson and assignments to grade" width="300"> <img src="docs/screenshots/en/start-student.png" alt="The student home page shows today’s lessons, assignments due soon and tasks to complete" width="300">

</details>

<details>
<summary>University academic staff: Check course registrations and waitlists</summary>

For each course, you can see how many places are filled and how many there are in total. The next column shows how many students are on the waitlist.

![Research proposal presentations: both places are taken and one student is on the waitlist](docs/screenshots/en/start-registration.png)

</details>

<details>
<summary>Japanese language school staff: Track application documents</summary>

For each applicant, the list shows the status of their documents, the next step and the deadline.

![Applicants with document progress, next steps, upcoming deadlines and staff responsible](docs/screenshots/en/start-intake.png)

</details>

<details>
<summary>Japanese language school staff: Confirm monthly attendance rates</summary>

The top of the page shows how many lessons still have missing marks. Students with the lowest attendance rates appear first.

![Monthly confirmation with 122 students, 4 lessons missing marks and the lowest attendance rates first](docs/screenshots/en/attendance-month.png)

</details>

<details>
<summary>Finance staff: Record a payment and issue a receipt</summary>

Find the student’s invoice. Check the payment against the bank statement, then record it. You can now issue a receipt.

![The document register includes a CNY 9,000 invoice for installment 2 alongside documents in Japanese yen](docs/screenshots/en/start-ledger.png)

</details>

See the [quick start guide](docs/快速上手.en.md) for screenshots and instructions for other roles.

## Try it out

Just want a look around? Use the [live demo](https://xuehangcrm-test.amiya.fun/). To run Xuehang on your own computer or server, follow the steps below.

Ask a colleague who knows how to use the command line to handle setup. Install Git, Docker and Docker Compose. Start Docker. Then run these commands in Bash (Git Bash on Windows):

```bash
git clone https://github.com/MRTangwin8/XueHang.git
cd XueHang
./deploy.sh
```

1. Open `http://localhost:8080` on the same computer. Enter the installation code shown in the terminal.
2. Choose SQLite as the database. Select **Test connection**, then **Next**.
3. Enter your campus details and choose an industry preset. If you import demo data, Xuehang uses 4 preset demo campuses instead.
4. Create an administrator account. Check **Import demo data** and select **Start installation**.
5. Sign in with the administrator account you just created.

If the installer finds existing tables, switch to an empty database. Don’t choose to clear the tables. This permanently deletes the existing data.

**Try another role.** The demo accounts below have random passwords. Use your administrator account to reset the password before signing in with a demo account.

| Sign in at | Account | Where to reset the password |
|---|---|---|
| Staff home page | Academic staff `jw01`, admissions advisor `sales01`, teacher `t01`, office staff `sw01` | Open **Settings → Accounts & roles → Staff accounts**. Select **More → Reset password**. |
| Student portal `/portal` | `S2026001`–`S2026020` | In the student’s details, select **More → Reset portal password**. |

By default, only the computer you used for installation can access Xuehang. For access from phones or other computers, follow the [deployment guide (Chinese)](docs/部署指南.md). For regular school use, reinstall with an empty database. Leave **Import demo data** unchecked. Then follow the [first-day checklist](docs/快速上手.en.md#first-day-checklist).

## Data and permissions

- **Where is the data stored?** Records stay in your school’s database. Uploaded files stay on your school’s server.
- **Who can see what?** Assign permissions by role. Choose **Own records only**, **Own campus** or **All**.
- **Who changed what?** Administrators can check the **Activity log**.
- **How do we make a backup?** For Docker installations, run `./deploy.sh backup` outside class hours. The service stops briefly during the backup. If you use an external MySQL, MariaDB or PostgreSQL database, back it up separately.

Before sending email, enter your school’s mail server details in **Email (SMTP) settings**.

## Documentation and help

- Getting started: [Quick start](docs/快速上手.en.md) · [User guide (Chinese)](docs/使用指南.md) · [Feature overview (Chinese)](docs/功能介绍.md)
- Installation and maintenance: [Deployment guide (Chinese)](docs/部署指南.md) · [Upgrade notes (Chinese)](docs/升级说明.md) · [Security notes (Chinese)](docs/安全说明.md)
- Problems or suggestions: [Open an issue](https://github.com/MRTangwin8/XueHang/issues). Include the version, your role, the steps you took and what happened.
- Help with deployment: Email [mrtangwin8@gmail.com](mailto:mrtangwin8@gmail.com).

## Tech stack and local development

| Component | Technology |
|---|---|
| Runtime and tooling | Node.js 24 (recommended) or Node.js 22.x starting with 22.12; npm workspaces, TypeScript |
| Backend `server/` | Fastify 5, Prisma 7, Zod 4 |
| Frontend `web/` | Vue 3, Vite 8, Element Plus, Pinia, vue-i18n 11 |
| Database | SQLite (default), MySQL / MariaDB, PostgreSQL |

Run `npm install` at the repository root. Open two terminals. Run `npm run dev:server` in one and `npm run dev:web` in the other. Open `http://localhost:5173` and follow the installation wizard.

Before submitting code, read the [development conventions (Chinese)](docs/开发约定.md) and [i18n conventions (Chinese)](docs/i18n约定.md).

## License

Xuehang is open source under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for copyright information and [third-party licenses (Chinese)](docs/第三方许可.md) for third-party components.
