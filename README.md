[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · [Español](README.es.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

# Xuehang · School management platform

Import your Excel roster with student IDs intact. Teachers take attendance on their phones, so office staff only need to follow up on missing marks and exceptions at month-end. If a student moves to Class B in June, May’s confirmed record still shows their attendance for each lesson in Class A.

Xuehang v1.8.0 combines an admissions CRM with school management tools for Japanese language schools, exam prep schools, universities and vocational colleges. Advisors, academic staff and teachers work from the same student record, from the first inquiry through enrollment, lessons and final payment.

**Open source and self-hosted** · **8 interface languages** · **Works on phones and computers**

Schools pay no software license fees for their own use. Your school provides the server, handles maintenance and keeps its data in its own environment. Import the demo data during setup to explore timetables and tuition documents on your first sign-in. When you’re ready to go live, you can [import existing students](docs/快速上手.en.md#existing-student-rosters) from Excel in batches.

[Try it out](#try-it-out) · [Get started by role](docs/快速上手.en.md)

The screenshots use Chinese demo data for people’s names and class names.

![Home shows overdue orders, student alerts, grades awaiting review and pay claims](docs/screenshots/en/start-office.png)

## Everyday problems at school

**“We spoke last week.” Your advisor is still searching WeChat and Excel.** Select the person’s name in **My customers** to see the last conversation and the next follow-up date. When they’re ready to enroll, select **Enroll as student**. The enrollment form opens with their details filled in.

**Next Wednesday’s class needs a different room.** In the **Week** view, select the session and choose **Change session**. For a recurring class, choose **This session only**, then change the room. If the school has enabled **Schedule change notifications**, check **Notify students and teachers** before saving. Everyone affected gets an in-app notification.

![Week shows group classes and one-on-one lessons by time, with filters for teacher, class and room](docs/screenshots/en/start-week.png)

**A student works at two shops. Neither job alone puts them over the limit.** In **Part-time work hours**, check the student’s **Part-time work permit** (資格外活動許可) and see the hours they reported across all employers. For students in Japan with **Student** (留学) status of residence, the default term-time check flags more than 28 hours in any rolling seven days. Record long vacations defined in the school’s regulations under **Extended breaks** to check daily hours separately.

**The filing deadline is near. Which applicants still need to send documents?** Before applying for a Certificate of Eligibility (COE, 在留資格認定証明書), staff can review applications for admission (出願) by intake term under **Applicants**. **Missing** and **Correction required** are listed separately. Select a name to check each document. File with immigration authorities yourself, then record progress in Xuehang. The system doesn’t file on your behalf.

**It’s month-end and you’re tallying every teacher’s hours again.** With **Automatically create pay claims after lessons** enabled, confirming a session creates a claim for the teacher under the school’s pay rules. Sessions the teacher has already claimed manually are skipped. If approved hours change, the difference goes through a separate review.

## A day at school, by role

Expand a role to see the demo screens, or follow along in the [quick start guide](docs/快速上手.en.md).

<details>
<summary>Admissions advisors · Who should I call first? Who’s ready for a trial lesson?</summary>

Open **Customers → Admissions pipeline** and start with overdue follow-ups in red.<br>
For someone still deciding, select **Book trial**. After the lesson, select **Record trial outcome**.<br>
Once they enroll, you can open their student record from their customer details.

![Admissions pipeline with each customer’s stage, sales representative, next follow-up and trial lesson options](docs/screenshots/en/start-pipeline.png)

</details>

<details>
<summary>Academic staff · Add new students to a class and plan next week’s lessons</summary>

In **Group class management**, select **Students** to check the roster for new students.<br>
Open **Timetable → By room**, compare room capacities and availability, then click an empty slot to schedule a session.<br>
After a last-minute change, return to **Week** to check the time and room.

![Room availability and bookings for one day, with each room’s capacity on the left](docs/screenshots/en/start-rooms.png)

</details>

<details>
<summary>Teachers · Find your lesson on your phone before you walk into class</summary>

Under **My classes today**, tap **View session**. For a group class, you can take attendance right there.<br>
After class, fill in the lesson record. If you have permission, tap **Confirm lesson held**.<br>
Return to **Home → Assignments to grade** to pick up where you left off.

<img src="docs/screenshots/en/start-teacher.png" alt="A teacher’s mobile home page shows the next lesson, how many students have been marked and assignments to grade" width="300">

</details>

<details>
<summary>Finance staff · Which installment does this bank transfer cover?</summary>

In **Tuition documents → Document register**, look up the invoice (請求書), the school’s notice of how much to pay.<br>
The second installment shown here is CNY 9,000. Select **Record payment** to fill in the outstanding balance for that installment. Earlier unpaid installments are credited first, in due date order.<br>
Check the bank statement, then select **Record payment and issue receipt**. Check the addressee and select **Confirm issue**. Only then does Xuehang issue the receipt (領収書), which serves as proof of payment.

![The document register includes a CNY 9,000 invoice for installment 2 alongside documents in Japanese yen](docs/screenshots/en/start-ledger.png)

</details>

<details>
<summary>Admissions and residence staff · Follow up on missing documents and check expiry dates</summary>

In **Admission process**, select an intake term and turn on **Pending only** to see who needs a follow-up.<br>
If a document falls short, describe what needs correcting. The applicant can resubmit it through the upload link.<br>
After enrollment, check each student’s status of residence in Japan, expiry date and attendance rate in **Residence overview**.

![Applicants with document progress, next steps, upcoming deadlines and staff responsible](docs/screenshots/en/start-intake.png)

</details>

<details>
<summary>University registrars · The class is full. Where is the student on the waitlist?</summary>

Open **Course registration** and check **Enrolled / capacity** and the waitlist count.<br>
Find the student in **Registration list**, then check **Registration history** for changes.<br>
Students can see their course grades in **My grades** only after staff confirm them at the end of term.

![Both seats in the research proposal presentation class are taken, with one student on the waitlist](docs/screenshots/en/start-registration.png)

</details>

<details>
<summary>School heads · What should I check with staff today?</summary>

Open **Home → Overdue orders** to see which payments are still outstanding.<br>
Review **Residence guidance**, then check **Part-time work hours** for open alerts.<br>
One student here reported 30 hours over seven consecutive days. Ask the teacher responsible to verify the shifts.

![Part-time work hours shows permit status, the highest seven-day total and open alerts](docs/screenshots/en/start-hours.png)

</details>

<details>
<summary>Student affairs｜Is this month’s attendance ready for the principal?</summary>

Check the banner for lessons with missing marks, then select “Take attendance” to fill them in.<br>
Students with low attendance come first. Open a row to see every lesson.<br>
After you select “Confirm this month”, later marks and class transfers no longer change the figures. To correct them, enter a reason and create a new version.

![Monthly confirmation with 122 students, 4 lessons missing marks and the lowest attendance rates first](docs/screenshots/en/attendance-month.png)

</details>

<details>
<summary>Students · Where’s my next class? What do I need to turn in?</summary>

Check the room, teacher and time for your next lesson on your phone’s home page.<br>
Once your teacher opens check-in, enter the class code or scan the QR code. Your check-in time appears on the home page.<br>
Tap **Homework** at the bottom to submit files. Come back later to see your teacher’s feedback.

<img src="docs/screenshots/en/start-student.png" alt="The student home page shows today’s lessons, assignments due soon and tasks to complete" width="300">

</details>

<details>
<summary>Parents and guardians · Follow your child’s progress without using their account</summary>

Open the time-limited, read-only link in the school’s email.<br>
Depending on what’s shared, you can see monthly attendance, published grades and progress report summaries.<br>
The screenshot shows the student’s sharing settings. Turning off either attendance or exam results also hides the entire progress report.

<img src="docs/screenshots/en/start-sharing.png" alt="Students can choose whether to share attendance, exam results, progress reports and residence details with guardians" width="300">

</details>

## Choosing a preset for your school

During installation, choose one of 10 industry presets and review **Recommended features**. After setup, open **Settings → Grades & profile settings** to see the exam types, grade templates and profile fields included in your preset.

| School | Industry preset | Where to start |
|---|---|---|
| Japanese language school | Japanese language school | Applications, residence status, part-time work hours, tuition documents, attendance checks and corrections to confirmed monthly records |
| University entrance exam prep school | Japan exam-prep school | EJU practice exams, target schools, application essays, interviews, one-on-one (VIP) lesson hours |
| University or vocational college | University / vocational college | Term-based courses and registration, residence status, tuition documents |

The other presets are **K-12 tutoring center (Japan)**, **K-12 tutoring center (China)**, **Language school**, **Study in Europe & North America**, **Art & music school**, **Vocational training & certification** and **General training center (minimal)**.

Six features are off by default: student intake, residence management, part-time work tracking, term-based academic affairs, invoices and receipts, and guardian briefings. **The installer preselects the features your preset recommends.** You can uncheck them. Importing demo data turns on all six. To change them later, go to **Settings → Business rules**. Enable residence management before tracking work hours. Manage presets under **Grades & profile settings → Industry presets**.

## Try it out

Ask whoever handles deployment to install Git, Docker and Docker Compose and start Docker. Run these commands in Bash (Git Bash on Windows):

```bash
git clone https://github.com/MRTangwin8/XueHang.git
cd XueHang
./deploy.sh
```

1. Note the installation code in the terminal. Open `http://localhost:8080` on the same computer. If you lose the code, run `./deploy.sh token`.
2. Enter the code. Once the environment checks pass, select **OK**. For a trial, choose SQLite and select **Test connection**. Once connected, select **Next**. If the installer finds existing tables, switch to an empty database. Deleting the tables destroys their data.
3. Complete **Site & campus**, choose an industry preset and review **Recommended features**. On the next screen, create an administrator account, check **Import demo data** and select **Start installation**. The demo database uses 4 preset campuses instead of the campus you entered and includes 10 teachers and 20 students.
4. Sign in as the administrator you just created. Select **View timetable** and find a group class. Then open **Students → Orders & payments → Tuition documents → Document register** and search for student ID `S2026016`. Look for the CNY 9,000 invoice for installment 2.

**Try another role.** The installer replaces the demo administrator `admin` with the account you create. Other demo accounts stay active but get random passwords by default. **Keep the public demo passwords** is unchecked by default and intended only for public demo sites. Checking it also lets the read-only account try scheduling and enables automatic weekly extensions for group classes.

| Sign in at | Demo accounts | How to get a password |
|---|---|---|
| Staff home page | Academic staff (教务) `jw01`–`jw02`, admissions advisors (市场销售) `sales01`–`sales02` | On a computer, open **Settings → Accounts & roles → Staff accounts** and select **More → Reset password** to set a new password. |
| Staff home page | Teachers (教师) `t01`–`t10`, office staff (事务) `sw01`, read-only administrator (只读管理员) `demo` | Use the same steps as above. |
| Student portal `/portal` | `S2026001`–`S2026020` | In the student’s details, select **More → Reset portal password** and save the generated password. |

By default, the server accepts connections only from the same computer. If the home page won’t open, ask the person who deployed it to run `./deploy.sh logs` and check the startup logs. To let colleagues try it on their phones, configure a reverse proxy and HTTPS as described in the [deployment guide (Chinese)](docs/部署指南.md). For production, install separately with an empty database, leave demo data unchecked and follow the [first-day checklist](docs/快速上手.en.md#first-day-checklist).

## Features

| Area | What you can do in Xuehang |
|---|---|
| Recruitment and enrollment | Check for duplicates, schedule follow-ups and trials, hand off customers, manage packages, installments and renewals |
| Scheduling and teaching | Run group classes, book VIP lessons, check for conflicts, take attendance, assign homework, give quizzes and arrange make-up lessons |
| Applications and admissions | Track target schools, review essays, book interviews, request document corrections and follow COE applications |
| Student records and credits | Manage registration, waitlists and lotteries, issue transcripts and certificates, check graduation eligibility |
| Finance and HR | Record payments and refunds, issue tuition documents, set pay rules and review claims |
| School and family communication | Send in-app notifications and email reminders, share progress reports and guardian briefings |

The interface is available in Simplified Chinese, Japanese, English, French, Spanish, Russian, Brazilian Portuguese and German. Xuehang doesn’t automatically translate the text of notices your school writes.

## Data and security

Your school hosts Xuehang. Records live in the database you configure, and uploaded files stay on the server. Assign permissions by role and choose a data scope: **Own records only**, **Own campus** or **All**. You can specify additional **Managed campuses** for staff working across campuses. Administrators can review the **Activity log**.

For Docker installations, run `./deploy.sh backup` when classes aren’t in session. The service stops briefly during the backup. Copy the archive from `backups/` to another device. It contains configuration files, uploads and the local SQLite database. Back up external MySQL, MariaDB or PostgreSQL databases separately.

Xuehang tracks immigration paperwork but **doesn’t connect to the immigration authorities’ filing system**. Work-hour alerts are based on recorded shifts. Staff verify payments and refunds before recording them. **Xuehang doesn’t process online payments or issue automatic refunds.** Email reminders require SMTP. Before creating upload or guardian links, save the **System URL** in **Email (SMTP) settings**.

## Documentation

- Getting started: [Quick start](docs/快速上手.en.md) · [User guide (Chinese)](docs/使用指南.md) · [Feature overview (Chinese)](docs/功能介绍.md)
- Installation and maintenance: [Deployment guide (Chinese)](docs/部署指南.md) · [Upgrade notes (Chinese)](docs/升级说明.md) · [Security notes (Chinese)](docs/安全说明.md)
- Contributing: [Development conventions (Chinese)](docs/开发约定.md) · [i18n conventions (Chinese)](docs/i18n约定.md) · [Third-party licenses (Chinese)](docs/第三方许可.md)

## Tech stack and development

| Layer | Technology |
|---|---|
| Runtime and tooling | Node.js 22.12 or later in the 22.x series, or Node.js 24 or later. npm workspaces, TypeScript |
| Backend `server/` | Fastify 5, Prisma 7 (multi-file schema and driver adapters), Zod 4, JWT, bcrypt, Nodemailer |
| Database | SQLite (default), MySQL / MariaDB, PostgreSQL |
| Frontend `web/` | Vue 3, Vite 8, Element Plus, Pinia, Vue Router, vue-i18n 11 |
| Exports | ExcelJS |
| Permissions and checks | 70 permissions, 41 check scripts (`scripts/check-*.mts`) |

Run `npm install` at the repository root. In separate terminals, run `npm run dev:server` and `npm run dev:web`. If you haven’t configured a database, open `http://localhost:5173` and follow the installation wizard. The student portal is at `/portal`.

[Report a bug or suggest a feature](https://github.com/MRTangwin8/XueHang/issues). For bugs, include the version, your role, the steps you took and what happened.

Need help with deployment? Email [mrtangwin8@gmail.com](mailto:mrtangwin8@gmail.com).

## License

Xuehang is open source under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for copyright and third-party notices.
