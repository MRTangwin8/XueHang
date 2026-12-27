[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · [Español](README.es.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

# XueHang · Plattform für die Unterrichtsverwaltung

Beim Import der Excel-Liste bleiben die Schülernummern erhalten. Die Lehrkräfte erfassen die Anwesenheit auf dem Smartphone, sodass das Sekretariat am Monatsende nur fehlende Einträge und Sonderfälle prüfen muss. Wechselt eine Schülerin im Juni in Klasse B, lässt sich im bestätigten Maibericht weiterhin für jede Stunde in Klasse A nachsehen, ob sie da war.

XueHang v1.8.0 verbindet ein CRM für die Schülergewinnung mit der Unterrichtsverwaltung. Es richtet sich an Japanisch-Sprachschulen, Vorbereitungsschulen für den Hochschulzugang, Universitäten und Fachschulen. Vom ersten Gespräch über die Anmeldung und den Unterricht bis zur Abrechnung arbeiten Beratung, Schulbüro und Lehrkräfte mit derselben Schülerakte.

**Open Source, von der Schule selbst betrieben** · **8 Oberflächensprachen** · **Auf dem Smartphone und am Computer**

Für die Nutzung an der eigenen Schule fallen keine Lizenzgebühren an. Die Schule stellt den Server bereit, übernimmt die Wartung und speichert die Daten in ihrer eigenen Umgebung. Wer bei der Installation Demodaten auswählt, kann gleich nach der ersten Anmeldung Stundenpläne und Belege einsehen. Für den regulären Betrieb lassen sich [bestehende Schülerlisten (Englisch)](docs/快速上手.en.md#existing-student-rosters) in mehreren Durchgängen aus Excel importieren.

[Ausprobieren](#ausprobieren) · [Einstieg nach Aufgabenbereich (Englisch)](docs/快速上手.en.md)

Die Personen- und Klassennamen auf den englischen Screenshots stammen aus den chinesischen Demodaten.

![Das Informationszentrum zeigt überfällige Aufträge, Warnhinweise zu Schülern, noch zu prüfende Noten und Vergütungsanträge](docs/screenshots/en/start-office.png)

## Kommt Ihnen das bekannt vor?

**„Darüber haben wir doch letzte Woche gesprochen.“ Die Beratung sucht noch in WeChat und Excel.** Klicken Sie unter „Meine Kunden“ auf den Namen. Dort finden Sie die bisherigen Gesprächsnotizen und den nächsten Rückruftermin. Entscheidet sich die Person für den Kurs, klicken Sie auf „Als Schüler aufnehmen“. Die vorhandenen Angaben werden in die Anmeldung übernommen.

**Nächsten Mittwoch findet der Unterricht ausnahmsweise in einem anderen Raum statt.** Öffnen Sie unter „Woche“ den Termin und klicken Sie auf „Termin ändern“. Wählen Sie bei einer Terminserie „Nur diesen Termin“ und ändern Sie den Raum. Hat die Schule „Benachrichtigung bei Planänderungen“ aktiviert, können Sie vor dem Speichern „Schüler und Lehrkräfte benachrichtigen“ ankreuzen. Die Betroffenen erhalten dann eine Nachricht im System.

![Wochenplan mit Gruppen- und Einzelunterricht nach Uhrzeit, filterbar nach Lehrkraft, Gruppe oder Raum](docs/screenshots/en/start-week.png)

**Eine Schülerin jobbt in zwei Geschäften. Für sich genommen bleibt jeder Job unter der Stundengrenze.** Unter „Nebenjobzeiten“ prüfen Sie die 資格外活動許可, die Erlaubnis, mit der ausländische Schüler in Japan in begrenztem Umfang arbeiten dürfen. Dort sehen Sie auch die Summe der gemeldeten Arbeitsstunden bei allen Arbeitgebern. Für den Aufenthaltsstatus „留学“ (Studium) prüft das System während der Unterrichtszeit standardmäßig, ob in einem beliebigen Zeitraum von 7 aufeinanderfolgenden Tagen mehr als 28 Stunden zusammenkommen. Tragen Sie die in der Schulordnung festgelegten längeren Ferien unter „Längere Ferien“ ein. Für diese Zeit werden die Arbeitsstunden auch tageweise geprüft.

**Die Abgabefrist rückt näher. Wem fehlt noch welches Dokument?** Vor dem Antrag auf das Certificate of Eligibility (COE, 在留資格認定証明書), eine Bescheinigung über die Voraussetzungen für den Aufenthalt in Japan, ruft das Sekretariat unter „Bewerber“ die Bewerbungen um Aufnahme (出願) für den jeweiligen Eintrittstermin auf. „Ausstehend“ und „Korrektur nötig“ sind getrennt ausgewiesen. Ein Klick auf den Namen öffnet die einzelnen Unterlagen. Die Schule reicht den Antrag selbst bei der japanischen Einwanderungsbehörde ein und dokumentiert anschließend den Stand in XueHang.

**Am Monatsende müssen Sie alle Stundenpläne noch einmal durchrechnen.** Ist „Nach dem Unterricht automatisch Vergütungsanträge erstellen“ aktiviert, erstellt das System bei der Bestätigung eines Unterrichtstermins anhand der Vergütungsregeln einen Antrag für die Lehrkraft. Bereits von der Lehrkraft eingereichte Termine werden nicht doppelt erfasst. Ändert sich die Stundenzahl nach der Freigabe, wird die Differenz gesondert zur Prüfung vorgelegt.

## Ein Tag an der Schule

Klappen Sie Ihren Aufgabenbereich auf, um die Demo zu sehen. Zum Mitmachen finden Sie die einzelnen Schritte im [Schnelleinstieg (Englisch)](docs/快速上手.en.md).

<details>
<summary>Beratung · Wen rufe ich zuerst zurück? Für wen kommt eine Probestunde infrage?</summary>

Öffnen Sie „Kunden → Anmeldeübersicht“. Überfällige Rückrufe sind rot markiert.<br>
Wer noch unentschlossen ist, kann eine Probestunde vereinbaren. Klicken Sie dazu auf „Probestunde buchen“ und nach der Probestunde auf „Ergebnis der Probestunde erfassen“.<br>
Nach der Aufnahme finden Sie die Schülerakte wieder in den Kundendetails.

![Anmeldeübersicht mit Stand der Anmeldung, zuständiger Vertriebskraft, nächstem Rückruf und Aktionen für die Probestunde](docs/screenshots/en/start-pipeline.png)

</details>

<details>
<summary>Schulbüro · Neue Schüler in die Gruppe aufnehmen und die nächste Woche planen</summary>

Klicken Sie unter „Gruppenunterricht verwalten“ auf „Schüler“ und prüfen Sie, ob die neuen Schüler auf der Liste stehen.<br>
Wechseln Sie im „Stundenplan“ zu „Nach Raum“. Prüfen Sie die Raumgröße und die freien Zeiten. Klicken Sie zum Einplanen auf ein freies Feld.<br>
Kontrollieren Sie nach einer kurzfristigen Änderung unter „Woche“ noch einmal Uhrzeit und Raum.

![Raumbelegung für einen Tag mit freien Zeiten und der Anzahl der Plätze pro Raum links](docs/screenshots/en/start-rooms.png)

</details>

<details>
<summary>Lehrkraft · Schon auf dem Weg zum Unterricht den Termin auf dem Smartphone aufrufen</summary>

Tippen Sie unter „Meine heutigen Unterrichtstermine“ auf „Unterrichtsdetails“. Bei Gruppen können Sie direkt die Anwesenheit erfassen.<br>
Tragen Sie nach der Stunde den Unterrichtsverlauf ein. Wenn Sie dazu berechtigt sind, tippen Sie auf „Unterricht als gehalten bestätigen“.<br>
Über „Aufgaben zur Korrektur“ auf der Startseite können Sie anschließend weiterkorrigieren.

<img src="docs/screenshots/en/start-teacher.png" alt="Mobile Startseite einer Lehrkraft mit dem nächsten Termin, der Zahl der bereits erfassten Schüler und den Aufgaben zur Korrektur" width="300">

</details>

<details>
<summary>Buchhaltung · Zu welcher Rate gehört diese Überweisung?</summary>

Suchen Sie unter „Schulgeldbelege → Belegregister“ nach der Rechnung (請求書), mit der die Schule zur Zahlung auffordert.<br>
Im Beispiel sind für die 2. Rate 9 000 CNY fällig. Klicken Sie auf „Zahlung erfassen“. Der offene Betrag dieser Rate wird vorgeschlagen. Offene frühere Raten werden in der Reihenfolge ihrer Fälligkeit zuerst beglichen.<br>
Gleichen Sie die Zahlung mit dem Kontoauszug ab und klicken Sie auf „Zahlung erfassen und Quittung ausstellen“. Prüfen Sie den Empfängernamen. Erst mit „Ausstellung bestätigen“ wird die Quittung (領収書) als Zahlungsnachweis erstellt.

![Belegregister mit der Rechnung über 9 000 CNY für die 2. Rate und Belegen in japanischen Yen](docs/screenshots/en/start-ledger.png)

</details>

<details>
<summary>Aufnahme und Aufenthalt · Unterlagen anfordern und Fristen für Aufenthaltstitel prüfen</summary>

Wählen Sie unter „Aufnahmeverfahren“ den Eintrittstermin und aktivieren Sie „Nur offene Aufgaben“.<br>
Beschreiben Sie bei unzureichenden Unterlagen, was zu korrigieren ist. Über den Einreichungslink können Bewerber die Unterlagen nachreichen.<br>
Prüfen Sie nach der Aufnahme unter „Aufenthaltsstatus und Fristen“ den Aufenthaltsstatus in Japan, die Aufenthaltsdauer und die Anwesenheitsquote.

![Bewerberliste mit dem Stand der Unterlagen, dem nächsten Schritt, der nächsten Frist und der zuständigen Person](docs/screenshots/en/start-intake.png)

</details>

<details>
<summary>Studienbüro · Der Kurs ist voll. Wer steht wo auf der Warteliste?</summary>

Prüfen Sie unter „Kursanmeldungen“ zunächst „Belegt / gesamt“ und die Zahl der Wartenden.<br>
Suchen Sie in der „Anmeldeliste“ nach der Person und prüfen Sie die Änderungen unter „Anmeldeverlauf“.<br>
Erst wenn die Fachnoten am Semesterende bestätigt sind, sehen die Schüler sie unter „Meine Noten“.

![Im Kurs zur Präsentation des Forschungsvorhabens sind 2 von 2 Plätzen belegt, eine Person steht auf der Warteliste](docs/screenshots/en/start-registration.png)

</details>

<details>
<summary>Schulleitung · Was muss ich heute mit den Verantwortlichen klären?</summary>

Klicken Sie im „Informationszentrum“ auf „Überfällige Aufträge“, um ausstehende Zahlungen zu prüfen.<br>
Sehen Sie unter „Aufenthaltsberatung“ nach und prüfen Sie dann unter „Nebenjobzeiten“ die offenen Warnungen.<br>
Im Beispiel hat ein Student für 7 aufeinanderfolgende Tage 30 Arbeitsstunden gemeldet. Bitten Sie die zuständige Lehrkraft, die Schichten zu prüfen.

![Nebenjobzeiten mit Status der Arbeitserlaubnis, höchster Stundensumme in 7 aufeinanderfolgenden Tagen und offenen Warnungen](docs/screenshots/en/start-hours.png)

</details>

<details>
<summary>Studierendenverwaltung｜Kann die Anwesenheitsquote dieses Monats an die Schulleitung gehen?</summary>

Oben steht, für wie viele Unterrichtstermine noch Anwesenheiten fehlen. Tragen Sie diese zuerst nach.<br>
Lernende mit niedriger Quote stehen ganz oben; eine Zeile öffnet jeden einzelnen Termin.<br>
Nach der Bestätigung ändern spätere Nachträge und Kurswechsel die Zahlen nicht mehr. Für eine Korrektur geben Sie einen Grund an und erstellen eine neue Version.

![Monatsbestätigung mit 122 Lernenden, 4 Terminen ohne vollständige Anwesenheit und den niedrigsten Quoten zuerst (englische Oberfläche)](docs/screenshots/en/attendance-month.png)

</details>

<details>
<summary>Schüler · Wo habe ich Unterricht und was muss ich danach abgeben?</summary>

Auf der Startseite sehen Sie auf dem Smartphone Raum, Lehrkraft und Uhrzeit der nächsten Stunde.<br>
Sobald die Lehrkraft die Anwesenheitsmeldung freigibt, geben Sie den Unterrichtscode ein oder scannen den QR-Code. Die Uhrzeit Ihrer Meldung erscheint auf der Startseite.<br>
Tippen Sie unten auf „Aufgaben“, um Dateien abzugeben und später die Korrekturen anzusehen.

<img src="docs/screenshots/en/start-student.png" alt="Mobile Startseite im Schülerportal mit dem heutigen Unterricht, bald fälligen Aufgaben und offenen Punkten" width="300">

</details>

<details>
<summary>Eltern und Erziehungsberechtigte · Wie läuft es in der Schule? Einblick ohne Schülerkonto</summary>

Öffnen Sie den befristeten Link aus der E-Mail der Schule. Er gewährt nur Lesezugriff.<br>
Je nach Freigabe sehen Sie die monatliche Anwesenheitsquote, veröffentlichte Noten und eine Zusammenfassung des Lernberichts.<br>
Das Bild zeigt die Freigaben im Schülerportal. Wird die Anwesenheit oder werden die Prüfungsnoten ausgeblendet, ist auch der gesamte Lernbericht nicht mehr sichtbar.

<img src="docs/screenshots/en/start-sharing.png" alt="Im Schülerportal lassen sich Anwesenheit, Prüfungsnoten, Lernbericht und Aufenthaltsdaten einzeln für Erziehungsberechtigte freigeben" width="300">

</details>

## Welche Vorlage passt zu Ihrer Schule?

Wählen Sie bei der Installation eine von 10 Branchenvorlagen aus und prüfen Sie unter „Empfohlene Funktionen“, was Ihre Schule braucht. Nach der Installation finden Sie die voreingestellten Prüfungsarten, Notenvorlagen und Profilfelder unter „Systemeinstellungen → Noten- und Profileinstellungen“.

| Einrichtung | Vorlage | Für den Einstieg |
|---|---|---|
| Japanisch-Sprachschule | Japanisch-Sprachschule | Bewerbungen, Aufenthaltsverwaltung, Nebenjobzeiten, Schulgeldbelege, Prüfung fehlender Anwesenheitseinträge, Bestätigung und Korrektur der Monatsberichte |
| Vorbereitung auf den Hochschulzugang | Vorbereitungsschule für Japan | EJU-Probeprüfungen, Studienwünsche, Bewerbungstexte, Bewerbungsgespräche, VIP-Stunden |
| Universität oder Fachschule | Universität / Fachschule | Semesterbetrieb, Aufenthaltsverwaltung, Schulgeldbelege |

Weitere Vorlagen: „Nachhilfeschule (Japan)“, „Nachhilfeschule (China)“, „Sprachschule“, „Studium in Europa und Nordamerika“, „Kunst- und Musikschule“, „Berufliche Qualifizierung und Zertifizierung“ und „Allgemeine Bildungseinrichtung (schlank)“.

In der Grundkonfiguration sind Aufnahmeverfahren, Aufenthaltsverwaltung, Nebenjobzeiten, Semesterbetrieb, Rechnungen und Quittungen sowie Elternberichte deaktiviert. **Der Installationsassistent wählt die von der Vorlage empfohlenen Funktionen vor.** Sie können die Häkchen entfernen. Mit Demodaten werden alle sechs Funktionen aktiviert. Später ändern Sie die Auswahl unter „Systemeinstellungen → Geschäftsregeln“. Für die Nebenjobzeiten müssen Sie zuerst die Aufenthaltsverwaltung aktivieren. Die Vorlagen verwalten Sie unter „Noten- und Profileinstellungen → Branchenvorlagen“.

## Ausprobieren

Für die Installation benötigen Sie Git, Docker und Docker Compose. Starten Sie Docker und führen Sie die folgenden Befehle in Bash aus (unter Windows z. B. in Git Bash):

```bash
git clone https://github.com/MRTangwin8/XueHang.git
cd XueHang
./deploy.sh
```

1. Notieren Sie den Installationscode aus dem Terminal und öffnen Sie auf demselben Computer `http://localhost:8080`. Mit `./deploy.sh token` können Sie den Code erneut anzeigen.
2. Geben Sie den Code ein und klicken Sie nach erfolgreicher Systemprüfung auf „OK“. Wählen Sie zum Ausprobieren SQLite und klicken Sie auf „Verbindung testen“. Klicken Sie erst nach erfolgreichem Test auf „Weiter“. Falls bereits Tabellen vorhanden sind, wechseln Sie zu einer leeren Datenbank. Beim Leeren der Tabellen gehen die vorhandenen Daten verloren.
3. Füllen Sie „Standort und Campus“ aus, wählen Sie eine Branchenvorlage und prüfen Sie „Empfohlene Funktionen“. Legen Sie im nächsten Schritt das Administratorkonto an, wählen Sie „Demodaten importieren“ und klicken Sie auf „Installation starten“. Anstelle des eingegebenen Standorts werden 4 vorgegebene Standorte verwendet. Die Demodaten enthalten 10 Lehrkräfte und 20 Schüler.
4. Melden Sie sich nach der Installation mit dem neuen Administratorkonto an. Klicken Sie auf „Stundenplan öffnen“ und suchen Sie einen Gruppentermin. Öffnen Sie dann „Schülerverwaltung → Aufträge & Zahlungen → Schulgeldbelege → Belegregister“. Suchen Sie mit der Schülernummer `S2026016` nach der Rechnung für die 2. Rate über 9 000 CNY.

**Eine andere Rolle ausprobieren.** Der Assistent ersetzt das Demokonto `admin` durch das von Ihnen angelegte Administratorkonto. Die übrigen Demokonten bleiben aktiv und erhalten standardmäßig zufällige Passwörter. Die Option „Öffentliche Demo-Passwörter behalten“ ist nur für öffentliche Demoseiten gedacht und standardmäßig nicht ausgewählt. Wenn Sie sie auswählen, dürfen auch Konten mit reinem Lesezugriff die Unterrichtsplanung ausprobieren. Außerdem werden die Termine für den Gruppenunterricht automatisch wochenweise fortgeschrieben.

| Zugang | Demokonten | Passwort |
|---|---|---|
| Startseite für Beschäftigte | Schulbüro (教务) `jw01`–`jw02`, Beratung (市场销售) `sales01`–`sales02` | Am Computer „Systemeinstellungen → Konten & Rollen → Personalkonten“ öffnen und unter „Mehr → Passwort zurücksetzen“ ein neues Passwort vergeben |
| Startseite für Beschäftigte | Lehrkräfte (教师) `t01`–`t10`, Sekretariat (事务) `sw01`, Administrator mit Lesezugriff (只读管理员) `demo` | Wie oben |
| Schülerportal `/portal` | `S2026001`–`S2026020` | In der Schülerakte „Mehr → Portal-Passwort zurücksetzen“ wählen und das erzeugte Passwort sichern |

Standardmäßig ist der Dienst nur auf dem lokalen Rechner erreichbar. Öffnet sich die Startseite nicht, kann die für die Installation zuständige Person mit `./deploy.sh logs` die Startprotokolle prüfen. Für einen Test auf dem Smartphone richten Sie einen Reverse Proxy und HTTPS gemäß der [Installationsanleitung (Chinesisch)](docs/部署指南.md) ein. Installieren Sie XueHang für den regulären Betrieb separat mit einer leeren Datenbank ohne Demodaten und gehen Sie die [Checkliste für den ersten Tag (Englisch)](docs/快速上手.en.md#first-day-checklist) durch.

## Funktionen im Überblick

| Bereich | Aufgaben in XueHang |
|---|---|
| Beratung und Anmeldung | Dubletten prüfen, Rückrufe planen, Probestunden buchen, Kunden übergeben, Kurspakete, Raten und Verlängerungen verwalten |
| Unterrichtsplanung und Unterricht | Gruppenunterricht und VIP-Termine planen, Konflikte prüfen, Anwesenheit erfassen, Aufgaben stellen, Tests und Nachholstunden organisieren |
| Studienwahl und Bewerbung | Studienwünsche erfassen, Bewerbungstexte korrigieren, Gespräche vereinbaren, Unterlagen nachfordern, COE-Verfahren verfolgen |
| Studienverwaltung und Leistungspunkte | Kurswahl, Wartelisten, Losverfahren, Notenübersichten, Prüfung der Abschlussvoraussetzungen, Bescheinigungen |
| Finanzen und Personal | Zahlungen und Erstattungen erfassen, Schulgeldbelege ausstellen, Vergütungsregeln festlegen und Anträge prüfen |
| Kontakt mit Schülern und Eltern | Interne Nachrichten, E-Mail-Erinnerungen, Lernberichte und Elternberichte |

Die Oberfläche ist auf vereinfachtem Chinesisch, Japanisch, Englisch, Französisch, Spanisch, Russisch, Portugiesisch (Brasilien) und Deutsch verfügbar. Mitteilungen, die die Schule selbst verfasst, werden nicht automatisch übersetzt.

## Daten und Sicherheit

Die Schule betreibt XueHang selbst. Geschäftsdaten liegen in der von ihr eingerichteten Datenbank, hochgeladene Dateien auf dem Server der Installation. Die Schule vergibt Berechtigungen nach Funktion. Der Zugriff lässt sich auf die eigenen Daten oder den eigenen Standort beschränken oder für alle Daten freigeben. Für standortübergreifend tätige Beschäftigte lässt sich zusätzlich festlegen, welche Standorte sie verwalten dürfen. Administratoren können das „Aktivitätsprotokoll“ einsehen.

Bei einer Docker-Installation können Sie außerhalb der Unterrichtszeit `./deploy.sh backup` ausführen. Während der Sicherung wird der Dienst kurz angehalten. Kopieren Sie das unter `backups/` erstellte Archiv auf ein anderes Gerät. Es enthält die Konfiguration, hochgeladene Dateien und die lokale SQLite-Datenbank. Externe MySQL-, MariaDB- oder PostgreSQL-Datenbanken müssen Sie separat sichern.

XueHang dokumentiert den Stand der Aufenthaltsverfahren. **Es besteht keine Anbindung an das Antragssystem der japanischen Einwanderungsbehörde.** Warnungen zu Arbeitszeiten beruhen auf den erfassten Schichten. Die zuständigen Mitarbeiter prüfen und erfassen Zahlungseingänge und Erstattungen selbst. **Onlinezahlungen und automatische Erstattungen sind nicht möglich.** Für E-Mail-Erinnerungen muss SMTP eingerichtet sein. Speichern Sie vor dem Erstellen von Upload- oder Elternlinks die „Systemadresse“ unter „E-Mail-Einstellungen (SMTP)“.

## Dokumentation

- Einstieg: [Schnelleinstieg (Englisch)](docs/快速上手.en.md) · [Benutzerhandbuch (Chinesisch)](docs/使用指南.md) · [Funktionsübersicht (Chinesisch)](docs/功能介绍.md)
- Installation und Wartung: [Installation (Chinesisch)](docs/部署指南.md) · [Updates (Chinesisch)](docs/升级说明.md) · [Sicherheit (Chinesisch)](docs/安全说明.md)
- Mitwirken: [Entwicklungsrichtlinien (Chinesisch)](docs/开发约定.md) · [i18n-Konventionen (Chinesisch)](docs/i18n约定.md) · [Drittlizenzen (Chinesisch)](docs/第三方许可.md)

## Technik und Mitarbeit

| Bereich | Technologien |
|---|---|
| Laufzeit und Werkzeuge | Node.js 22.x ab 22.12 oder Node.js ab Version 24; npm workspaces, TypeScript |
| Backend `server/` | Fastify 5, Prisma 7 (Schema auf mehrere Dateien verteilt, Treiberadapter), Zod 4, JWT, bcrypt, Nodemailer |
| Datenbank | SQLite (Standard), MySQL / MariaDB, PostgreSQL |
| Frontend `web/` | Vue 3, Vite 8, Element Plus, Pinia, Vue Router, vue-i18n 11 |
| Export | ExcelJS |
| Berechtigungen und Prüfungen | 70 Berechtigungen, 41 Prüfskripte (`scripts/check-*.mts`) |

Führen Sie im Stammverzeichnis des Repositorys `npm install` aus. Starten Sie dann in zwei getrennten Terminals `npm run dev:server` und `npm run dev:web`. Ist noch keine Datenbank eingerichtet, öffnen Sie `http://localhost:5173` und folgen Sie dem Installationsassistenten. Das Schülerportal erreichen Sie unter `/portal`.

[Fehlermeldungen und Funktionsvorschläge](https://github.com/MRTangwin8/XueHang/issues) sind willkommen. Geben Sie bei Fehlern die Version, Ihre Rolle, die einzelnen Schritte und das tatsächliche Ergebnis an.

Hilfe bei der Bereitstellung erhalten Sie per E-Mail: [mrtangwin8@gmail.com](mailto:mrtangwin8@gmail.com).

## Lizenz

XueHang steht unter der [Apache License 2.0](LICENSE). Angaben zum Urheberrecht und Hinweise zu Drittanbietern finden Sie in [NOTICE](NOTICE).
