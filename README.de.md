[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · [Español](README.es.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

# XueHang · Plattform für die Unterrichtsverwaltung

XueHang ist eine Open-Source-Software für die Schüleraufnahme und die Unterrichtsverwaltung. Sie eignet sich für Nachhilfe, Sprachkurse und die Vorbereitung auf ein Studium im In- oder Ausland. Auch Japanisch-Sprachschulen, Universitäten und Fachschulen können sie nutzen. Die Beratung erfasst Anfragen und Probestunden. Bei der Anmeldung kann sie aus dem Kundeneintrag eine Schülerakte anlegen. Schulbüro, Lehrkräfte und Buchhaltung sehen darin anschließend die für ihre Aufgaben freigegebenen Angaben. Die aktuelle Version ist v1.8.2.

- **Keine Lizenzgebühren:** Für die Nutzung an der eigenen Schule fallen keine Lizenzgebühren an.
- **Vorlagen für verschiedene Schularten:** Bei der Installation wählen Sie eine von 10 Branchenvorlagen. Damit sind Prüfungsarten, Notenvorlagen und Profilfelder bereits eingerichtet. Sie können diese später ändern.
- **Auf dem Smartphone und am Computer:** Die Oberfläche steht in 8 Sprachen zur Verfügung.
- **Bisherige Schülernummern behalten:** Mit „[Eingeschriebene Schüler importieren](docs/快速上手.en.md#existing-student-rosters)“ übernehmen Sie Ihre Excel-Liste samt Schülernummern (Anleitung auf Englisch).

**[Online-Demo öffnen](https://xuehangcrm-test.amiya.fun/)**. Wählen Sie eine Rolle, zum Beispiel Schüler, Lehrkraft oder Schulbüro, und legen Sie ohne Registrierung los. Sie erhalten eine eigene Kopie der Daten und können alles ändern. Nach 15 Minuten ohne Aktivität, spätestens nach 2 Stunden, wird sie gelöscht. Die Demodaten sind auf Chinesisch, die Oberfläche lässt sich auf 8 Sprachen umstellen. Bitte geben Sie keine echten personenbezogenen Daten ein.

[Ausprobieren](#ausprobieren) · [Zur passenden Schulart](#so-nutzen-verschiedene-schulen-xuehang) · [Einstieg nach Aufgabenbereich (Englisch)](docs/快速上手.en.md)

Die Personen- und Klassennamen auf den englischen Screenshots stammen aus den chinesischen Demodaten.

![Das Informationszentrum zeigt überfällige Aufträge, Warnhinweise zu Schülern, noch zu prüfende Noten und Gehaltsanträge](docs/screenshots/en/start-office.png)

## Mit und ohne Verwaltungssystem

Viele Schulen arbeiten mit Chatgruppen, Excel und Papierlisten. So ändern sich dieselben Aufgaben:

| | Ohne Verwaltungssystem | Mit XueHang |
|---|---|---|
| **Anfragen betreuen** | Gespräche liegen im Messenger der einzelnen Berater. Wer übernimmt, fängt von vorn an. | Alle Kontakte stehen in der Akte des Interessenten. Wer übernimmt, kann alles nachlesen. |
| **Unterricht verlegen** | Sie prüfen selbst, ob Raum und Lehrkraft frei sind, ändern den Plan in Excel und schreiben alle einzeln an. | XueHang warnt, wenn Raum, Lehrkraft oder Schüler schon verplant sind. Nach dem Speichern ist der Plan für alle aktuell. Sie können auch eine Mitteilung im System senden. |
| **Stunden im Einzelunterricht** | Jede Stunde wird von Hand abgestrichen. Um die verbleibenden Stunden zu prüfen, müssen Sie in den Listen suchen. Dass sie knapp werden, wird leicht übersehen. | Stunden werden bei der Buchung reserviert und nach der Bestätigung abgezogen. Schüler sehen ihre verbleibenden Stunden auf dem Smartphone. Wer nur noch wenige hat, steht in einer Liste. |
| **Anwesenheit im Gruppenunterricht** | Die Anwesenheit wird auf Papier notiert und am Monatsende in Excel übertragen. Lücken fallen kaum auf. | Lehrkräfte erfassen die Anwesenheit auf dem Smartphone. Die Anwesenheitsquote wird automatisch berechnet. Termine mit fehlenden Einträgen werden aufgelistet. |
| **Hausaufgaben einsammeln** | Hausaufgaben gehen im Gruppenchat unter. Um zu sehen, wer nichts abgegeben hat, müssen Sie den Verlauf durchsuchen. | Schüler geben mit dem Smartphone ab, Lehrkräfte korrigieren alles an einem Ort. Sie sehen, wer noch nicht abgegeben hat. Vor dem Abgabetermin wird automatisch erinnert. |
| **Schüler, die zurückfallen** | Wiederholtes Fehlen und nicht abgegebene Aufgaben fallen oft erst am Monatsende auf oder wenn Eltern nachfragen. | Die zuständige Lehrkraft wird benachrichtigt, wenn jemand mehrmals hintereinander fehlt, wiederholt Aufgaben nicht abgibt oder eine niedrige Anwesenheitsquote hat. |
| **Offene Zahlungen** | Sie vergleichen Kontoauszüge mit Tabellen, um Rückstände zu finden, und schreiben dann alle einzeln an. | Sind Raten festgelegt, sehen Sie, wer wie viel schuldet und wie viele Tage die Zahlung überfällig ist. Sind Rechnungen und Quittungen aktiviert und für Schüler sichtbar, werden diese vor der Fälligkeit erinnert. |
| **Vergütung der Lehrkräfte** | Am Monatsende zählen Sie die Stunden einzeln im Plan. | Legen Sie Vergütungsregeln fest und aktivieren Sie die automatische Erstellung von Gehaltsanträgen. Jeder bestätigte Termin ergibt einen Antrag, den Sie am Monatsende prüfen. |

![Wochenplan mit Gruppen- und Einzelunterricht nach Uhrzeit, filterbar nach Lehrkraft, Gruppe oder Raum](docs/screenshots/en/start-week.png)

## So nutzen verschiedene Schulen XueHang

Die folgenden Abschnitte stellen die Branchenvorlagen vor, die Sie bei der Installation auswählen können. Lesen Sie direkt den Abschnitt zu Ihrer Schulart.

### Nachhilfeschule (China)

- Die Schülerakte enthält Felder für Klassenstufe, besuchte Schule, Sorgeberechtigte und Telefonnummer der Eltern. Sie können auch die Art der Förderung angeben: Nachhilfe in allen Fächern oder in einem Fach, Begabtenförderung oder Wettbewerbsvorbereitung.
- Lehrkräfte tragen die Ergebnisse der monatlichen Tests, der Zwischenprüfungen und der Abschlussprüfungen ein. XueHang berechnet Durchschnittsnoten, Bestehensquoten und Rangplätze. Die Schule entscheidet, ob Schüler ihren Rang sehen können.
- Die Ergebnisse von Zhongkao und Gaokao erfassen Sie nach Fächern. Sie stehen zusammen mit den laufenden Noten in der Schülerakte.

### Nachhilfeschule (Japan)

- Die Aufnahmeprüfungen für die Mittel- und Oberstufe sowie der Common Test for University Admissions sind voreingestellt. Auch Ergebnisse von EIKEN, Kanji Kentei und Suken können Sie erfassen.
- Es gibt Notenvorlagen für vier Fächer in der Grundschule, fünf Fächer in der Mittelstufe und Probeprüfungen in der Oberstufe.
- Aktivieren Sie den „Elternbericht“, tragen Sie die E-Mail-Adressen der Eltern ein und klicken Sie auf „Link senden“. Über den Link können Eltern ohne eigenes Konto die für sie freigegebenen Anwesenheitsdaten und veröffentlichten Ergebnisse schulinterner Prüfungen einsehen.

### Sprachschule

- IELTS, TOEFL, TOEIC, CET-4, CET-6 und JLPT sind voreingestellt. Sie können auch Kurse für Koreanisch, Französisch, Deutsch, Spanisch und weitere Sprachen anbieten.
- Vom Einstufungstest bis zur vollständigen Probeprüfung bleibt jedes Ergebnis in der Schülerakte. Bei IELTS-Probeprüfungen tragen Sie die Punkte für Hören, Sprechen, Lesen und Schreiben ein. XueHang berechnet den Durchschnitt.
- Lehrkräfte können eigene Fragen formulieren und daraus Tests zusammenstellen. Schüler bearbeiten die Aufgaben auf dem Smartphone. Aufgaben mit festgelegten Lösungen wertet XueHang automatisch aus.

### Studium in Europa und Nordamerika

- Die Vorlage umfasst SAT, ACT, A-Levels, IB, AP, GRE und GMAT sowie Sprachtests wie IELTS und TOEFL.
- Schüler reichen Motivationsschreiben und ergänzende Bewerbungstexte online ein. Lehrkräfte schicken die überarbeiteten Texte mit ihren Anmerkungen zurück.
- Sie können Wunschhochschulen, Bewerbungsunterlagen und Fristen gemeinsam im Blick behalten.

### Vorbereitungsschule für Japan

- Für EJU-Probeprüfungen gibt es Vorlagen für Geisteswissenschaften und Naturwissenschaften. Standardmäßig können Sie für jeden Schüler die Ergebnisse von bis zu drei offiziellen EJU-Prüfungen nach Fächern erfassen.
- Studienwünsche, Bewerbungsfristen und Zulassungsentscheidungen stehen zusammen in der Akte.
- Lehrkräfte können Motivationsschreiben online korrigieren. Schüler können online Probeinterviews buchen.

### Japanisch-Sprachschule

- Für jeden Eintrittstermin sehen Sie den Stand der Bewerbungsunterlagen und der Anträge auf das Certificate of Eligibility (COE, 在留資格認定証明書). In der Bewerberliste sehen Sie, wer Unterlagen nachreichen oder korrigieren muss.
- XueHang zählt die Arbeitsstunden aus allen Nebenjobs eines Schülers zusammen. Bei Überschreitung der Höchstgrenze erscheint eine Warnung. XueHang warnt Sie auch kurz vor Ablauf der erlaubten Aufenthaltsdauer.
- Sobald Sie die Anwesenheitsquoten für den Monat bestätigen, stehen die Werte fest. Auch ein späterer Klassenwechsel ändert sie nicht.
- XueHang erfasst nur den Verfahrensstand. **Die Schule muss die Anträge selbst bei der japanischen Einwanderungsbehörde einreichen.**

### Universität / Fachschule

- Die Plätze werden nach Eingang der Anmeldungen, per Los oder durch die Studienverwaltung vergeben. Bei Vergabe nach Eingang der Anmeldungen gibt es für volle Kurse eine Warteliste. Meldet sich jemand ab, rückt die erste Person auf der Warteliste nach, die die Teilnahmevoraussetzungen weiterhin erfüllt.
- Sobald die Studienverwaltung die Kursnoten bestätigt, zählt XueHang die Leistungspunkte zusammen und berechnet den Notendurchschnitt (GPA). Auf dieser Grundlage stellt die Studienverwaltung Notenübersichten aus und prüft die Abschlussvoraussetzungen.
- Sie können Beurlaubungen, die Wiederaufnahme des Studiums und Studienabbrüche dokumentieren. Außerdem können Sie Studien- und Abschlussbescheinigungen ausstellen.

### Kunst- und Musikschule

- Sie können praktische Prüfungen, musikalische Stufenprüfungen, Wettbewerbe und Ausstellungen erfassen.
- Bei Portfolios bewerten Sie Kreativität, Technik, Ausarbeitung und Ausdruck getrennt. Die Kriterien können Sie ändern.

### Berufliche Qualifizierung und Zertifizierung

- Sie können Ergebnisse für folgende Prüfungen erfassen: Nissho Bookkeeping, IT Passport, Fundamental Information Technology Engineer Examination und Specified Skilled Worker (SSW) Skills Test.
- Bei schulinternen Prüfungen können Sie Theorie und Praxis getrennt benoten.

Passt keine dieser Vorlagen, wählen Sie „Allgemeine Bildungseinrichtung (schlank)“. Sie beginnen mit wenigen Feldern und ergänzen bei Bedarf eigene. Die beschriebenen Funktionen stehen allen Schularten zur Verfügung. Sie können sie auch nach der Installation in den „Systemeinstellungen“ aktivieren.

## Funktionen im Überblick

| Bereich | Aufgaben |
|---|---|
| Beratung und Anmeldung | Doppelte Kundeneinträge erkennen, an Rückrufe erinnern, Probestunden buchen, Kunden übergeben, Kurspakete, Raten und Verlängerungen verwalten |
| Stundenplan und Unterricht | Gruppenunterricht planen, Einzelstunden buchen, Terminüberschneidungen prüfen, Anwesenheit erfassen, Hausaufgaben stellen, Tests durchführen, abwesenden Schülern Unterrichtsmaterial zum Nachholen schicken |
| Studienwahl und Prüfungen | Studienwünsche erfassen, Bewerbungstexte korrigieren, Bewerbungsgespräche vereinbaren, schulinterne Prüfungen verwalten und externe Prüfungsergebnisse erfassen |
| Verwaltung an Japanisch-Sprachschulen | Bewerbungsunterlagen, Stand der COE-Anträge, Ablauf der Aufenthaltsfrist, Arbeitszeiten in Nebenjobs, Bestätigung der Anwesenheitsquoten |
| Studienverwaltung und Leistungspunkte | Kurswahl, Wartelisten, Losverfahren, Notenübersichten, Prüfung der Abschlussvoraussetzungen, Bescheinigungen |
| Finanzen und Personal | Zahlungen und Erstattungen erfassen, Rechnungen (請求書) und Quittungen (領収書) ausstellen, Vergütungsregeln festlegen und Anträge prüfen |
| Nachrichten und Elternkontakt | Interne Nachrichten, E-Mail-Erinnerungen, Lernberichte und Kurzberichte für Eltern über Anwesenheit und Noten |

Einzelheiten finden Sie in der [Funktionsübersicht (Chinesisch)](docs/功能介绍.md).

## Einblick in die Oberfläche

Klappen Sie einen Abschnitt auf, um die Screenshots zu sehen. Sie zeigen Demodaten.

<details>
<summary>Schulbüro: Freie Räume finden und Unterricht planen</summary>

Sie sehen für jeden Raum die Belegung des Tages. Klicken Sie auf ein freies Feld, um eine Stunde einzuplanen.

![Raumbelegung für einen Tag mit freien Zeiten und der Anzahl der Plätze pro Raum links](docs/screenshots/en/start-rooms.png)

</details>

<details>
<summary>Lehrkräfte und Schüler: XueHang auf dem Smartphone nutzen</summary>

Lehrkräfte können ihren Stundenplan einsehen, die Anwesenheit erfassen und Aufgaben korrigieren. Schüler sehen, in welchem Raum der Unterricht stattfindet. Sie können sich anwesend melden und Hausaufgaben abgeben.

<img src="docs/screenshots/en/start-teacher.png" alt="Mobile Startseite einer Lehrkraft mit der laufenden Unterrichtsstunde, der Zahl der erfassten Schüler aus der vorherigen Stunde und den Aufgaben zur Korrektur" width="300"> <img src="docs/screenshots/en/start-student.png" alt="Mobile Startseite im Schülerportal mit dem heutigen Unterricht, bald fälligen Aufgaben und offenen Punkten" width="300">

</details>

<details>
<summary>Studienverwaltung der Universität: Kursbelegung und Wartelisten einsehen</summary>

Für jeden Kurs sehen Sie, wie viele Plätze belegt sind und wie viele es insgesamt gibt. Daneben steht, wie viele Personen auf der Warteliste sind.

![Im Kurs zur Vorstellung der Forschungsvorhaben sind beide Plätze belegt. Eine Person steht auf der Warteliste.](docs/screenshots/en/start-registration.png)

</details>

<details>
<summary>Verwaltung der Japanisch-Sprachschule: Stand der Bewerbungsunterlagen prüfen</summary>

Die Liste zeigt für jeden Bewerber den Stand der Unterlagen, den nächsten Schritt und die Frist.

![Bewerberliste mit dem Stand der Unterlagen, dem nächsten Schritt, der nächsten Frist und der zuständigen Person](docs/screenshots/en/start-intake.png)

</details>

<details>
<summary>Verwaltung der Japanisch-Sprachschule: Anwesenheitsquoten für den Monat bestätigen</summary>

Oben auf der Seite steht, für wie viele Stunden noch Einträge fehlen. Die Schüler mit den niedrigsten Anwesenheitsquoten stehen ganz oben auf der Liste.

![Monatsbestätigung mit 122 Lernenden und 4 Unterrichtsstunden mit fehlenden Anwesenheitseinträgen. Die niedrigsten Anwesenheitsquoten stehen oben (englische Oberfläche).](docs/screenshots/en/attendance-month.png)

</details>

<details>
<summary>Buchhaltung: Zahlung erfassen und Quittung ausstellen</summary>

Suchen Sie die Rechnung des Schülers. Prüfen Sie den Zahlungseingang auf dem Kontoauszug. Erfassen Sie die Zahlung. Anschließend können Sie die Quittung ausstellen.

![Belegregister mit der Rechnung über 9 000 CNY für die 2. Rate und Belegen in japanischen Yen](docs/screenshots/en/start-ledger.png)

</details>

Screenshots und Anleitungen für weitere Aufgabenbereiche finden Sie im [Schnelleinstieg (Englisch)](docs/快速上手.en.md).

## Ausprobieren

Nur mal umsehen? Dann nutzen Sie die [Online-Demo](https://xuehangcrm-test.amiya.fun/). Wenn Sie XueHang auf Ihrem Computer oder Server installieren möchten, folgen Sie den Schritten unten.

Für diesen Schritt brauchen Sie jemanden, der mit der Befehlszeile vertraut ist. Installieren Sie Git, Docker und Docker Compose. Starten Sie Docker. Führen Sie dann die folgenden Befehle in Bash aus (unter Windows z. B. in Git Bash):

```bash
git clone https://github.com/MRTangwin8/XueHang.git
cd XueHang
./deploy.sh
```

1. Öffnen Sie auf demselben Computer `http://localhost:8080`. Geben Sie den Installationscode aus dem Terminal ein.
2. Wählen Sie SQLite als Datenbank. Klicken Sie auf „Verbindung testen“ und dann auf „Weiter“.
3. Geben Sie die Daten Ihres Standorts ein und wählen Sie eine Branchenvorlage. Wenn Sie Demodaten importieren, verwendet XueHang stattdessen 4 vorgegebene Demostandorte.
4. Legen Sie ein Administratorkonto an. Setzen Sie das Häkchen bei „Demodaten importieren“ und klicken Sie auf „Installation starten“.
5. Melden Sie sich mit dem neuen Administratorkonto an.

Falls der Installationsassistent bereits vorhandene Tabellen meldet, wechseln Sie zu einer leeren Datenbank. Wählen Sie nicht die Option zum Leeren der Tabellen. Dabei gehen die vorhandenen Daten unwiederbringlich verloren.

**Eine andere Rolle ausprobieren.** Die folgenden Demokonten haben zufällig vergebene Passwörter. Setzen Sie zuerst mit dem Administratorkonto das jeweilige Passwort zurück. Melden Sie sich dann mit dem Demokonto an.

| Zugang | Konto | Wo Sie das Passwort zurücksetzen |
|---|---|---|
| Startseite für Beschäftigte | Schulbüro `jw01`, Beratung `sales01`, Lehrkraft `t01`, Sekretariat `sw01` | Öffnen Sie „Systemeinstellungen → Konten & Rollen → Personalkonten“. Klicken Sie auf „Mehr → Passwort zurücksetzen“. |
| Schülerportal `/portal` | `S2026001`–`S2026020` | Wählen Sie in der Schülerakte „Mehr → Portal-Passwort zurücksetzen“. |

Standardmäßig lässt sich XueHang nur auf dem Computer öffnen, auf dem Sie es installiert haben. Für den Zugriff per Smartphone oder von anderen Computern folgen Sie der [Installationsanleitung (Chinesisch)](docs/部署指南.md). Installieren Sie XueHang für den regulären Schulbetrieb mit einer leeren Datenbank neu. Lassen Sie „Demodaten importieren“ dabei deaktiviert. Gehen Sie anschließend die [Checkliste für den ersten Tag (Englisch)](docs/快速上手.en.md#first-day-checklist) durch.

## Daten und Berechtigungen

- **Wo liegen die Daten?** Die Schule speichert ihre Daten in der eigenen Datenbank. Hochgeladene Dateien liegen auf dem Server der Schule.
- **Wer darf was sehen?** Die Schule vergibt Berechtigungen nach Aufgabenbereich. Der Zugriff kann die eigenen Daten, den eigenen Standort oder alle Daten umfassen.
- **Wer hat was geändert?** Administratoren können das „Aktivitätsprotokoll“ einsehen.
- **Wie sichern Sie die Daten?** Führen Sie bei einer Docker-Installation `./deploy.sh backup` außerhalb der Unterrichtszeit aus. Während der Sicherung wird der Dienst kurz angehalten. Externe MySQL-, MariaDB- oder PostgreSQL-Datenbanken müssen Sie separat sichern.

Tragen Sie vor dem ersten E-Mail-Versand den Mailserver der Schule unter „Systemeinstellungen → E-Mail-Einstellungen (SMTP)“ ein.

## Dokumentation und Hilfe

- Einstieg: [Schnelleinstieg (Englisch)](docs/快速上手.en.md) · [Benutzerhandbuch (Chinesisch)](docs/使用指南.md) · [Funktionsübersicht (Chinesisch)](docs/功能介绍.md)
- Installation und Wartung: [Installation (Chinesisch)](docs/部署指南.md) · [Updates (Chinesisch)](docs/升级说明.md) · [Sicherheit (Chinesisch)](docs/安全说明.md)
- Probleme oder Vorschläge: [Issue erstellen](https://github.com/MRTangwin8/XueHang/issues). Geben Sie die Version, Ihre Rolle, die einzelnen Schritte und das tatsächliche Ergebnis an.
- Hilfe bei der Installation: Schreiben Sie an [mrtangwin8@gmail.com](mailto:mrtangwin8@gmail.com).

## Technik und lokale Entwicklung

| Bereich | Technologien |
|---|---|
| Laufzeit und Werkzeuge | Node.js 24 (empfohlen) oder Node.js 22.x ab 22.12; npm workspaces, TypeScript |
| Backend `server/` | Fastify 5, Prisma 7, Zod 4 |
| Frontend `web/` | Vue 3, Vite 8, Element Plus, Pinia, vue-i18n 11 |
| Datenbank | SQLite (Standard), MySQL / MariaDB, PostgreSQL |

Führen Sie im Stammverzeichnis des Repositorys `npm install` aus. Öffnen Sie zwei Terminals. Starten Sie im ersten `npm run dev:server` und im zweiten `npm run dev:web`. Öffnen Sie `http://localhost:5173` und folgen Sie dem Installationsassistenten.

Lesen Sie vor dem Einreichen von Code die [Entwicklungsrichtlinien (Chinesisch)](docs/开发约定.md) und die [i18n-Konventionen (Chinesisch)](docs/i18n约定.md).

## Lizenz

XueHang steht unter der [Apache License 2.0](LICENSE). Angaben zum Urheberrecht finden Sie in [NOTICE](NOTICE). Die Lizenzen der verwendeten Drittkomponenten finden Sie unter [Drittlizenzen (Chinesisch)](docs/第三方许可.md).
