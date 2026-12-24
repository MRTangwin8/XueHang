[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · [Español](README.es.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

# XueHang · Plattform für die Unterrichtsverwaltung

Quelloffenes CRM und Unterrichtsverwaltungssystem für japanische Sprachschulen, Prüfungsvorbereitung, Nachhilfe und berufliche Bildung. Das Kollegium betreut Lernende von der ersten Anfrage bis zur Notenveröffentlichung. Am Smartphone lassen sich Stundenpläne einsehen, Aufgaben abgeben und Anträge stellen.

Prüfungsvorbereitung in Japan (Standard), Nachhilfe in China, Sprachunterricht und eine reduzierte allgemeine Vorlage. Prüfungen, Zertifikate, Fächer, Felder und Auswahllisten sind anpassbar. Erneuter Import erhält vorhandene Daten. Auch Unterrichtsfächer lassen sich mit einem Klick importieren und später bearbeiten.

Anleitungen auf Chinesisch: [Funktionen](docs/功能介绍.md) · [Bedienung](docs/使用指南.md) · [Bereitstellung](docs/部署指南.md)

![Übersicht](docs/screenshots/en/dashboard.png)

## Schwerpunkte

Die folgenden Funktionen sind standardmäßig deaktiviert. Sie lassen sich unter „Geschäftsregeln“ einzeln einschalten: **Semesterbetrieb aktivieren** · **Aufenthaltsverwaltung aktivieren** · **Nebenjobzeiten erfassen** · **Rechnungen und Quittungen aktivieren** · **Elternberichte aktivieren**. LINE-Benachrichtigungen schalten Sie unter „Einstellungen für LINE-Benachrichtigungen“ ein.

- **Branchenvorlagen** — Bei der Installation stehen 10 Vorlagen zur Wahl: Prüfungsvorbereitung in Japan, Japanisch-Sprachschule, Universität oder Fachschule, Nachhilfe in Japan, Nachhilfe in China, Sprachschule, Studium in Europa und Nordamerika, Kunst- und Musikschule, berufliche Qualifizierung und Zertifizierung sowie eine schlanke allgemeine Vorlage. Sie können jede Vorlage jederzeit erneut importieren. Beim Import lassen sich auch empfohlene Funktionen wie die Aufenthaltsverwaltung oder der Semesterbetrieb aktivieren.
- **Notenverwaltung** — Erstellen Sie Monats-, Probe-, Zwischen- und Abschlussprüfungen mit Fachvorlagen. Fügen Sie Punkte aus Excel ein und bilden Sie Summe oder Mittelwert oder geben Sie das Ergebnis selbst ein. Rang, Durchschnitt, Bestehensquote, Verteilung und individuelle Entwicklung sind einsehbar. Ergebnisse lassen sich nach Excel exportieren und veröffentlichen.
- **Prüfungen und Zertifikate** — Für JLPT, EJU, IELTS (Mittelwert), TOEFL, Zhongkao, Gaokao und CET sind Stufen, Höchstpunktzahl, Fächer, Anzahl der Versuche und Prüfungsmonate einstellbar.
- **Stammdaten** — Legen Sie Sichtbarkeit, Pflichtangabe und Bezeichnung je Feld fest. Ändern Sie etwa „Abschluss“ in „Klassenstufe“ oder „Sprachschule“ in „Aktuelle Schule“.
- **Von der Anfrage zur Anmeldung** — Übernehmen Sie Kontakte aus dem gemeinsamen Pool und dokumentieren Sie Gespräche, Anmeldung, Kurspakete, Zahlungen und Erstattungen.
- **Raumbelegung** — Gruppen, Einzelunterricht (VIP) und weitere Buchungen teilen einen Kalender. Termine lassen sich wöchentlich oder alle paar Wochen wiederholen, Feiertage werden ausgelassen; dabei werden Überschneidungen für Räume, Lehrkräfte und Lernende geprüft.
- **Änderungshinweise und Kalender-Abo** — Lernende und Lehrkräfte werden über neue, verschobene und abgesagte Stunden benachrichtigt; zusammengehörige Änderungen kommen in einer Nachricht. Stundenpläne lassen sich in Google, Outlook oder Apple Kalender abonnieren.
- **Stundenkonto** — Gesamte, bestätigte, offene und verbleibende Einzelstunden werden getrennt geführt. Lernende bestätigen selbst oder die Schule aktiviert die automatische Bestätigung nach Unterrichtsende.
- **Lernangebote** — Anwesenheit, Beratungs- und Interviewtermine, Dokumentenkorrektur, Druckkosten, Mitteilungen und Downloads.
- **Aufgaben je Termin** — Wählen Sie Anhänge, Frist und optionale Bewertung. Lernende reichen Text, Fotos, PDF oder Audio ein. Vergeben Sie Punkte und Kommentare, senden Sie kommentierte Fotos zurück oder fordern Sie eine neue Abgabe an. Alle Fassungen bleiben erhalten. Manuelle und automatische Erinnerungen vor Fristablauf ergänzen die gemeinsame Korrekturliste für Aufgaben, Freitext und Dokumente.
- **Kursinhalte** — Erstellen Sie Einheiten aus Terminen und ordnen Sie Dateien, Videolinks, Texte, Tests und Aufgaben der Vorbereitung, dem Unterricht oder der Nachbereitung zu. Planen Sie Freigaben, kopieren Sie Inhalte in andere Gruppen, prüfen Sie Aufrufe und übernehmen Sie Aufgabennoten. Lernende finden alles unter „Meine Kurse“.
- **Warnungen und Lernstand** — Betreuende Lehrkräfte können einstellbare Hinweise auf wiederholtes Fehlen, überfällige Aufgaben und niedrige Anwesenheit bestätigen. Entschuldigungen, fehlende Anwesenheitslisten und Befreiungen zählen nicht. Die Übersicht zeigt für 30 oder 90 Tage Anwesenheit, Aufgaben und Testverlauf sowie Fehlerschwerpunkte, VIP-Reststunden und nächste Beratungsschritte.
- **Selbstständige Anmeldung zum Unterricht** — Projizieren Sie einen alle 30 Sekunden wechselnden Code und einen QR-Code. Eingabe oder Scan füllt die Anwesenheitsliste. Mehrfach genutzte Geräte werden markiert, der Zugang lässt sich auf das Schulnetz beschränken und Änderungen werden protokolliert.
- **Fragenpool und Online-Tests** — Einfach- und Mehrfachauswahl, Richtig/Falsch, Reihenfolge, Lücken und manuell bewerteter Freitext mit gemeinsamen Lesetexten und Hörbeispielen. Import aus Excel oder JSON des EJU-Vokabeltools, feste oder zufällige Auswahl, Wiedergabelimit und Zuweisung an Gruppen oder Einzelpersonen. Fehlerheft, freies Üben, öffentliche Tests mit optionaler Übernahme ins CRM, automatische Bewertung, Excel-Export und Notenübernahme. Die Analyse zeigt Schwierigkeit, Trennschärfe, Antwortverteilung und Reliabilität (KR-20) und markiert fragwürdige Lösungen und zu attraktive Ablenker.
- **Automatische Vergütungsanträge** — Bestätigte Termine werden nach Stunden, Terminen oder Teilnehmerzahl mit Festpreis oder individuellem Stundensatz mal Faktor berechnet. Wochenend-, Feiertags- und Abendzuschläge sind kombinierbar. Grundlage sind Plan- oder Stempelzeiten. Bei Änderungen oder Ausfall folgen Neuberechnung oder Differenzbuchung mit Sammelfreigabe nach Filter. Fahrtkosten werden tageweise berechnet.
- **Berechtigungen** — Rollen gelten für eigene Daten, einen Standort oder alle Daten. Weitere Standorte sind je Konto möglich. Gruppen plant standardmäßig die Unterrichtsverwaltung. Notenansicht, Eingabe, Freigabe und Verwaltung sind getrennt. Prüfbereiche für Vergütungen sind individuell einstellbar. Für Demos und Audits gibt es eine Adminrolle mit reinem Lesezugriff.
- **Stundenplan der Lernenden** — Wochen- und Monatsansicht vereinen Gruppen- und Einzeltermine mit Raum, Lehrkraft, Anwesenheit und Unterrichtsnotizen. Abgeschlossene Einzelstunden lassen sich direkt bestätigen.
- **Zwei Portale** — Getrennte Zugänge für Personal und Lernende, mobil nutzbar und in acht Sprachen verfügbar.
- **Bereitstellung** — Docker-Image, Installationsskript und Browserassistent für SQLite, MySQL, MariaDB oder PostgreSQL. SMTP ermöglicht Benachrichtigungen und das Zurücksetzen von Passwörtern.
- **Von der Anfrage bis zur Verlängerung** — Die Aufnahmeübersicht ordnet Interessierte nach Bearbeitungsstand. Planen Sie Rückrufe im Kalender, buchen Sie Probestunden und erfassen Sie Rückmeldungen. Nach der Anmeldung behalten Sie verbleibende Einzelstunden, Verlängerungen, Raten und Zahlungsrückstände im Blick.
- **Kursinhalte und Nachholen** — Lehrkräfte bündeln Materialien, Aufgaben und Tests nach Einheit und planen Mitteilungen für einzelne Klassen. Wer fehlt, erhält veröffentlichte Inhalte, Aufgaben und Links zu Aufzeichnungen als Paket. Das Nacharbeiten ändert den Anwesenheitseintrag nicht.
- **Üben mit direkter Rückmeldung** — Automatisch auswertbare Antworten lassen sich einzeln prüfen und erläutern. Geprüfte Antworten sind gesperrt. Übungen zählen nicht für die Gesamtnote. Bei benoteten Tests können Lehrkräfte Zeit und Versuche individuell anpassen sowie Schwierigkeit, Trennschärfe und Antwortverteilung auswerten.
- **Notenbuch und zweisprachige Lernberichte** — Tests, Hausaufgaben, Prüfungen, Anwesenheit und manuelle Noten werden nach Kategorie gewichtet. Änderungen erfordern eine Begründung. Lernberichte lassen sich für einen gewählten Zeitraum in einer oder zwei Sprachen veröffentlichen.
- **Semesterbetrieb** — Legen Sie Semester, Unterrichtszeiten, Stundenpläne und Lehrpläne fest. Die Kursbelegung erfolgt nach Eingang oder per Los, jeweils mit Warteliste. Nach Bestätigung der eingereichten Noten durch die Studienverwaltung lassen sich GPA und erforderliche Leistungspunkte prüfen und Leistungsnachweise auf Chinesisch, Japanisch oder Englisch ausstellen.
- **Anträge** — Anpassbare Formulare, Anhänge, ein- oder zweistufige Genehmigung, Rückgabe zur Ergänzung und Ergebnisdownload. Auch ohne Semesterbetrieb nutzbar.
- **Bewerbungen in Japan** — Ordnen Sie Studienwünsche nach Einrichtung und Bewerbungsrunde, prüfen Sie Unterlagen und Fristen und erfassen Sie Rückmeldungen zu Prüfungen und Gesprächen. Zugelassene Personen und Zusagen werden getrennt gezählt. Lernende können nur ihren eigenen Stand einsehen.
- **Massenimport** — Kontakte, Stammdaten der Lernenden und vorläufige Semesternoten aus Excel importieren.
- **Aufenthaltsverwaltung für japanische Sprachschulen** — Die „Aufenthaltsübersicht“ zeigt Aufenthaltsstatus, Ablaufdatum und Erlaubnis für zusätzliche Tätigkeiten. Das System erinnert stufenweise an Fristen, berechnet Anwesenheitsquoten nach Unterrichtseinheiten und erstellt bei anhaltend niedrigen Quoten Beratungsaufgaben. Drei Excel-Berichte stehen auf Japanisch und Chinesisch bereit.
- **Rechnungen und Quittungen** — Stellen Sie Rechnungen gesammelt nach Bestellung, Rate oder Klasse aus und erstellen Sie für jede Zahlung eine Quittung. Sie können auf Japanisch, Chinesisch oder Englisch drucken und Empfänger, Stempel, Bankverbindung und Steueranzeige anpassen. Lernende erhalten vor Fälligkeit jeder Rate automatisch eine Erinnerung und bei Zahlungsverzug eine weitere.
- **Nebenjobzeiten** — Lernende tragen ihre Schichten ein. Die Arbeitszeiten aller Nebenjobs werden zusammengerechnet. Lehrkräfte erhalten eine Warnung, wenn die Summe in einem beliebigen Zeitraum von 7 aufeinanderfolgenden Tagen 28 Stunden oder in längeren Ferien 8 Stunden pro Tag überschreitet. Das gilt auch, wenn keine gültige Arbeitserlaubnis vorliegt.
- **LINE-Benachrichtigungen** — Nach der Verknüpfung ihres LINE-Kontos erhalten Beschäftigte und Lernende interne Benachrichtigungen auch über LINE. Bei Noten, Schulgebühren und anderen vertraulichen Themen zeigt LINE nur die Kategorie und den Anmeldelink an.
- **Unterrichtsumfang prüfen** — Prüfen Sie die Unterrichtseinheiten jeder Klasse nach Schuljahr, Woche oder Monat. Der Abgleich mit den Vorgaben für anerkannte japanische Sprachschulen (760 Unterrichtseinheiten und 35 Unterrichtswochen pro Jahr) zeigt frühzeitig, wo im Stundenplan noch Unterricht fehlt.
- **Elternbericht** — Hinterlegen Sie bis zu drei Erziehungsberechtigte pro Person. Befristete Leselinks kommen per E-Mail, ein Konto ist nicht nötig. Monatsbericht und Ansicht berücksichtigen die Freigaben der Lernenden. Die Schule entscheidet, ob Minderjährige widersprechen können.

## Bildschirmansichten

| Raumbuchung | Wochenansicht |
|---|---|
| ![Raumbuchung](docs/screenshots/en/schedule-board.png) | ![Wochenansicht](docs/screenshots/en/schedule-week.png) |

| Noteneingabe | Statistik |
|---|---|
| ![Noteneingabe](docs/screenshots/en/grades-entry.png) | ![Statistik](docs/screenshots/en/grades-stats.png) |

| Notenverlauf | Prüfungen und Zertifikate |
|---|---|
| ![Notenverlauf](docs/screenshots/en/student-grades.png) | ![Prüfungen und Zertifikate](docs/screenshots/en/student-form.png) |

| Branchenvorlagen | Prüfungsarten |
|---|---|
| ![Branchenvorlagen](docs/screenshots/en/settings-presets.png) | ![Prüfungsarten](docs/screenshots/en/settings-exams.png) |

| Kontakte | CRM-Berichte |
|---|---|
| ![Kontakte](docs/screenshots/en/crm-customers.png) | ![CRM-Berichte](docs/screenshots/en/crm-stats.png) |

| Lernendenprofil | Bestellungen |
|---|---|
| ![Lernendenprofil](docs/screenshots/en/student-detail.png) | ![Bestellungen](docs/screenshots/en/orders.png) |

| Mein Stundenplan | Startseite für Lernende |
|---|---|
| ![Mein Stundenplan](docs/screenshots/en/portal-timetable.png) | ![Startseite für Lernende](docs/screenshots/en/portal-home.png) |

| Stundenplan | Globale Suche |
|---|---|
| ![Stundenplan](docs/screenshots/en/timetable.png) | ![Globale Suche](docs/screenshots/en/global-search.png) |

| Währung | Verwaltete Standorte |
|---|---|
| ![Währung](docs/screenshots/en/rules-currency.png) | ![Verwaltete Standorte](docs/screenshots/en/user-managed-campuses.png) |

| Englische Ansicht | Japanische Ansicht |
|---|---|
| ![Englische Ansicht](docs/screenshots/en-grades-stats.png) | ![Japanische Ansicht](docs/screenshots/ja-settings-presets.png) |

<p align="center">
  <img src="docs/screenshots/en/mobile-portal-timetable.png" alt="Mobiler Stundenplan" width="260" />
  <img src="docs/screenshots/en/mobile-portal-grades.png" alt="Mobile Notenansicht" width="260" />
  <img src="docs/screenshots/en/mobile-board.png" alt="Mobile Raumbuchung" width="260" />
</p>

| Testansicht | Vergütungsregeln |
|---|---|
| ![Testansicht](docs/screenshots/en/quiz-player.png) | ![Vergütungsregeln](docs/screenshots/en/wage-rules.png) |

| Abgaben | Korrektur |
|---|---|
| ![Abgaben](docs/screenshots/en/hw-detail.png) | ![Korrektur](docs/screenshots/en/hw-grade.png) |

| Kursinhalte | Meine Kurse |
|---|---|
| ![Kursinhalte](docs/screenshots/en/course-space.png) | ![Meine Kurse](docs/screenshots/en/portal-course.png) |

| Warnmeldungen | Anwesenheit melden |
|---|---|
| ![Warnmeldungen](docs/screenshots/en/alerts.png) | ![Anwesenheit melden](docs/screenshots/en/checkin-dialog.png) |

## Funktionsübersicht

| Bereich | Funktionen |
|---|---|
| Informationszentrum | Neue Mitteilungen und Dateien, rollenbezogene Aufgaben, heutige Termine und Beratungen, eigene und gemeinsame Tagesberichte |
| CRM | Eigene, gemeinsame und alle Kontakte, Nachverfolgung, Kanäle, Partner, Berichte und Ranglisten |
| Lernende | Anmeldung, eigene und alle Lernenden, Profile, Prüfungen, Zertifikate, Zulassungen, Noten, Bestellungen, Zahlungen, Erstattungen, Kurse und Pakete |
| Unterrichtsverwaltung | Raumbuchung, Stundenplan, Monatsansicht, Serienplanung, Einzelunterricht, Gruppen und Räume |
| Lehrkräfte | Schulmitteilungen, Stundenplan, betreute Lernende, Unterrichtsnotizen, Downloads und Vergütungsanträge |
| Lernangebote | Anwesenheit, Buchung und Protokolle von Beratungen und Interviews, Dokumentenkorrektur, Druck, Mitteilungen und Dateien |
| Aufgaben | Nach Termin oder Gruppe, Abgabeliste, Korrektur, erneute Abgabe, Fristerinnerungen, offene Korrekturen und Notenübernahme |
| Kursinhalte | Einheiten vor, während und nach dem Unterricht, Erzeugung aus Terminen, zeitgesteuerte und gemeinsame Veröffentlichung, Aufrufe, Erinnerungen und Kopien in andere Gruppen |
| Warnungen und Anwesenheit | Fehlserien, Fristüberschreitungen, geringe Anwesenheit, Bestätigung, Lernstand, Code- und QR-Projektion, Gerätehinweise, IP-Beschränkung und Änderungen |
| Individuelle Tests | Fristverlängerung, zusätzliche Versuche und mehr Zeit pro Person |
| Lernen | Sofortkorrektur je Frage, Nachholmaterial, geplante Gruppenmitteilungen und ein- oder zweisprachige Berichte |
| Notenbuch | Gewichtung von Tests, Aufgaben, Prüfungen, Anwesenheit und manuellen Noten, Ausnahmen, Änderungshistorie und Veröffentlichung |
| Semester und Belegung (standardmäßig deaktiviert) | Zeitraster, Verzeichnis, Stundenplan, Anmeldung, Warteliste, Losverfahren, Fachnoten, GPA, Abschlussvoraussetzungen und Leistungsnachweise auf Chinesisch, Japanisch oder Englisch |
| Anträge | Anpassbare Formulare, Anhänge, ein- oder zweistufige Genehmigung, Rückgabe zur Ergänzung und Ergebnisdownload. Auch ohne Semesterbetrieb nutzbar. |
| Umfragen und Lehrevaluation | Anonym oder namentlich, Gruppenbewertung, Erinnerungen, Auswertungen und CRM-Übernahme mit Einwilligung bei öffentlichen Umfragen |
| Verwaltung | Anmeldephasen, Wiedervorlagen, Probestunden und Feedback, VIP-Reststunden, Verlängerungen, Raten, Rückstände und Summen je Währung |
| Bewerbungen in Japan | Einrichtungen, Runden, Prioritäten, Unterlagen, Kalender, Prüfungen, Gespräche, zugelassene Personen und Zusagen; nur Lesezugriff für Lernende |
| Massenimport | Kontakte, Stammdaten der Lernenden und vorläufige Semesternoten aus Excel |
| Aufenthaltsverwaltung (standardmäßig deaktiviert) | Verlauf, Fristen, Anwesenheit je Einheit, fehlende Erfassungen separat, Beratungsaufgaben und drei chinesisch-japanische Excel-Berichte |
| Rechnungen und Quittungen (standardmäßig deaktiviert) | Rechnungen gesammelt ausstellen, Quittungen ausgeben, Belege neu ausstellen oder für ungültig erklären, Belegregister, Druck auf Japanisch, Chinesisch oder Englisch, Erinnerungen an fällige Raten und Einsicht im Studierendenportal |
| Nebenjobzeiten und Unterrichtsumfang | Schichterfassung, Warnungen bei Überschreitung der 28-Stunden-Grenze oder des Tageslimits in längeren Ferien, Monatsmeldung, Excel-Export und Prüfung der Unterrichtseinheiten je Klasse |
| LINE-Benachrichtigungen (standardmäßig deaktiviert) | Verknüpfung des persönlichen LINE-Kontos, Versand nach Kategorie, Monatsverbrauch, Limit und Fehlerstatus, Testversand |
| Elternberichte (standardmäßig deaktiviert) | Kontakte, befristete Leselinks per E-Mail, Monatsberichte, Datenschutz und Freigaben für Minderjährige |
| Personal | Vergütungsprüfung, Einzelübersichten, Excel-Export und Prüfbereiche |
| Einstellungen | Name, Logo, Anmeldetexte, Farben, Regeln, Listen, Vorlagen, Prüfungen, Noten, Profile, E-Mail, Personalnummern, Rollen, Standorte, Fächer und Protokoll |
| Lernportal | Start, Gruppen und Einzelstunden pro Woche oder Monat, Kurse, Aufgaben, Anwesenheit, Tests, Noten, Stunden, Termine, Korrektur, Druck, Mitteilungen und Downloads |

Menüs und Aktionen richten sich nach den Berechtigungen. Regeln und Grenzen — Anleitungen auf Chinesisch: [Funktionen](docs/功能介绍.md)

## Branchenvorlagen

| Vorlage | Prüfungen und Zertifikate | Notenvorlagen | Profil |
|---|---|---|---|
| Prüfungsvorbereitung in Japan (Standard) | JLPT, EJU (3 Termine, 8 Fächer), TOEFL, TOEIC, IELTS | EJU-Proben für Geistes- und Naturwissenschaften, JLPT-Probe, Fachtest | Vollständiges Bewerbungsprofil |
| Japanisch-Sprachschule | JLPT nach Abschnitten, EJU, J.TEST, NAT-TEST, BJT, JFT-Basic | Zwischen- und Abschlussprüfungen in 6 Fächern, Einstufungstest, JLPT- und EJU-Probetests, Fachtest | Ergänzt das Kursniveau und Angaben zum Studium oder Berufseinstieg. Empfohlen: Aufnahmeverfahren, Aufenthaltsverwaltung, Erfassung der Nebenjobzeiten und Rechnungsstellung |
| Universität / Fachschule | JLPT, EJU, TOEIC | Semesterleistungen und Abschlussprüfung, Theorie und Praxis, Fachtest | „Einschreibungsart“ ersetzt „Fachrichtung“, der Werdegang nach dem Abschluss kommt hinzu. Empfohlen: Semesterbetrieb, Aufenthaltsverwaltung und Rechnungsstellung |
| Nachhilfeschule (Japan) | Aufnahmeprüfungen für die Mittel- und Oberstufe, Common Test for University Admissions, EIKEN, Kanji Kentei, Suken | Grundschule: 4 Fächer; Mittelstufe: 5 Fächer; Probetest für die Oberstufe, Fachtest | Klassenstufen nach dem japanischen Schulsystem, Angaben zu Visum und Einreise nach Japan ausgeblendet. Empfohlen: Elternberichte und Rechnungsstellung |
| Nachhilfe in China | Zhongkao, Gaokao (Chinesisch, Mathematik, Fremdsprache, Physik, Chemie, Biologie, Politik, Geschichte, Geografie), Cambridge English, Wettbewerbe | Grundschule: Chinesisch, Mathematik, Englisch; Mittelstufe: 5 Fächer; Oberstufe: Natur- oder Geisteswissenschaften; Fachtest | Klassenstufe und aktuelle Schule statt Abschluss und Sprachschule; Visum und Einreise nach Japan ausgeblendet |
| Sprachschule | IELTS (Mittelwert), TOEFL (120-Punkte-Skala und seit 2026 Skala von 1 bis 6), TOEIC, CET-4/6, JLPT nach Abschnitten | Probetests für IELTS, TOEFL, TOEIC und JLPT, Fachtest | Englischer Name statt lateinischer Umschrift, zusätzlich Kursrichtung und Lernziel |
| Studium in Europa und Nordamerika | SAT, ACT, IB, A-Level, AP, GRE, GMAT, IELTS, TOEFL, Duolingo English Test, PTE Academic | Probetests für SAT, IELTS und TOEFL, Fachtest | Englischer Name statt lateinischer Umschrift, Dokumenttypen für Bewerbungen im Ausland. Empfohlen: Rechnungsstellung |
| Kunst- und Musikschule | Praktische Kunstprüfung, praktische Musikprüfung, gemeinsame Aufnahmeprüfung für Kunsthochschulen, musikalische Stufenprüfung, Wettbewerbe und Ausstellungen | Kunstpraxis, Musikpraxis, Mappenbewertung, Fachtest | Ergänzt die Kursrichtung und blendet Angaben zu Visum und Einreise nach Japan aus. Empfohlen: Rechnungsstellung |
| Berufliche Qualifizierung und Zertifizierung | Nissho Bookkeeping, IT Passport, Fundamental Information Technology Engineer Examination, Specified Skilled Worker (SSW) Skills Test, JFT-Basic, JLPT, TOEIC | Theorie und Praxis, Probetests für Nissho Bookkeeping (Grade 2 und Grade 3), Fachtest | Ergänzt Kursrichtung und Lernziel. Empfohlen: Rechnungsstellung |
| Allgemein (reduziert) | Zertifikate und Stufenprüfungen | Theorie und Praxis, Fachtest | Grundfelder |

Beim Import bleiben alle Daten erhalten. Prüfungsarten mit bereits erfassten Noten behalten ihre Einstellungen. Nur wenn sie in der neuen Vorlage fehlen, werden sie ausgeblendet. Bisherige Einträge in Auswahllisten bleiben erhalten, sind aber ausgeblendet. Die Liste der Unterrichtsfächer wird nur um neue Fächer ergänzt.

## Sprachen

Chinesisch (vereinfacht) (`zh-CN`) · Englisch (`en`) · Japanisch (`ja`) · Französisch (`fr`) · Spanisch (`es`) · Russisch (`ru`) · Portugiesisch (Brasilien) (`pt`) · Deutsch (`de`)

Der Browser speichert die Sprachauswahl. Prüfungen, Fächer und Optionen der Vorlagen werden übersetzt, eigene Bezeichnungen, Namen und Mitteilungen bleiben im Original.

## Technik

| Ebene | Technik |
|---|---|
| Laufzeit | Node.js 22+ · npm workspaces · TypeScript |
| Server `server/` | Fastify 5 · Prisma 7 (Schema in mehreren Dateien und Treiberadapter) · Zod 4 · JWT · bcrypt · Nodemailer |
| Datenbank | SQLite · MySQL / MariaDB · PostgreSQL |
| Frontend `web/` | Vue 3 · Vite 8 · Element Plus · Pinia · Vue Router · vue-i18n 11 |
| Export | ExcelJS |

## Schnellstart

### Docker-Installation mit einem Befehl (empfohlen)

```bash
git clone https://github.com/MRTangwin8/XueHang.git
```

```bash
cd XueHang && ./deploy.sh
```

Der Dienst lauscht standardmäßig nur lokal auf Port 8080. Richten Sie mit Nginx oder IIS einen HTTPS-Reverse-Proxy ein. Öffnen Sie die Website, geben Sie den Installationscode aus dem Terminal ein, wählen Sie Datenbank und Vorlage und erstellen Sie ein Administratorkonto. Standard ist SQLite. Bestehende MySQL-, MariaDB- oder PostgreSQL-Server lassen sich anbinden. Persistente Dateien liegen unter `./data`.

Das Skript baut das Image, startet den Dienst und zeigt den Code an. Zum kurzen Testen — `DIRECT=1 ./deploy.sh` → `http://server-ip:8080`.

Sichern Sie externe Datenbanken separat. Proxy, Updates, Sicherungen, Demo mit Lesezugriff und Installation ohne Docker — Anleitungen auf Chinesisch: [Bereitstellung](docs/部署指南.md)

### Aus dem Quellcode starten

```bash
npm install
npm run dev:server
```

```bash
npm run dev:web
```

Empfohlen wird Node.js 24. Starten Sie Server und Weboberfläche im Stammverzeichnis des Repositorys in getrennten Terminals. Ohne `DATABASE_URL` öffnen Sie `http://localhost:5173/` und verwenden den Code aus dem Terminal oder aus `server/.install-token`. Lernende nutzen `/portal`. Vor dem Produktivbetrieb führen Sie `cd web && npm run build` aus.

Der Assistent richtet Datenbank, Website, Standort, Vorlage und Administratorkonto ein und aktiviert die Anwendung im selben Prozess. Nutzen Sie im Produktivbetrieb einen Reverse-Proxy. Anleitungen auf Chinesisch: [Bereitstellung](docs/部署指南.md)

### Lokale Entwicklung und Demo

Für eine isolierte lokale Demo kopieren Sie `server/.env.example` nach `server/.env`, behalten die SQLite-Entwicklungsadresse bei und setzen ein zufälliges `JWT_SECRET`.

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Initialisieren Sie die Demodatenbank im Stammverzeichnis:

```bash
npm run db:generate -w server
cd server && npx prisma db push && npm run db:seed && cd ..
```

Starten Sie die Dienste in zwei Terminals:

```bash
npm run dev:server
```

```bash
npm run dev:web
```

Personal: `http://localhost:5173/` · Lernende: `http://localhost:5173/portal`

### Demokonten

| Rolle | Konto | Passwort |
|---|---|---|
| Superadministrator | `admin` | `admin123` |
| Unterrichtsverwaltung | `jw01` | `123456` |
| Vertrieb | `sales01` | `123456` |
| Lehrkraft | `t01`–`t04` | `123456` |
| Sekretariat | `sw01` | `123456` |
| Administrator mit Lesezugriff (Demo) | `demo` | `demo123456` |
| Lernportal | `S2026001`–`S2026006` | `123456` |

Diese Konten sind nur für die mit `npm run db:seed` erstellte lokale Demodatenbank vorgesehen. Beim Import der Beispieldaten über den Assistenten werden sie automatisch gesperrt. Die Administration muss sie entsperren und die Passwörter zurücksetzen.

## Dokumentation

Anleitungen auf Chinesisch:

| Dokument | Inhalt |
|---|---|
| [Funktionen](docs/功能介绍.md) | Funktionen, Regeln und Grenzen |
| [Bedienung](docs/使用指南.md) | Abläufe für Administration, Unterrichtsverwaltung, Vertrieb, Lehrkräfte, Sekretariat und Lernende |
| [Bereitstellung](docs/部署指南.md) | Installation, Datenbanken, Build, Proxy, Sicherung und Produktivstart |
| [Upgrade-Hinweise](docs/升级说明.md) | Hinweise je Version, Prüfung nach dem Upgrade, Rollback und Weiterverwendung einer bestehenden Datenbank |
| [Sicherheit](docs/安全说明.md) | Schutzmaßnahmen, bekannte Probleme und Prüfungen vor dem Start |
| [Drittlizenzen](docs/第三方许可.md) | Lizenzprüfung der Abhängigkeiten |
| [Entwicklungsrichtlinien](docs/开发约定.md) · [Lokalisierung](docs/i18n约定.md) | Verzeichnisse, API und Übersetzung |

## Sicherheit und Datensicherung

Passwörter werden gehasht und Fehlversuche begrenzt. Die API prüft JWT und Zugriffsrechte. Dateityp und Signatur werden kontrolliert, Dateizugriffe erfordern eine Anmeldung und Aktionen werden protokolliert. Verwenden Sie HTTPS und ein starkes zufälliges `JWT_SECRET`, deaktivieren Sie Demokonten und sichern Sie Datenbank und Uploads. Für E-Mail-Hinweise, Leselinks und das Zurücksetzen von Passwörtern ist SMTP erforderlich. Elternlinks benötigen zusätzlich die öffentliche Website-URL (`siteUrl`). Vor dem Produktivstart — Anleitungen auf Chinesisch: [Sicherheit](docs/安全说明.md)

## Lizenz

[Apache License 2.0](LICENSE) · Urheberrecht und Hinweise zu Dritten: [NOTICE](NOTICE)

## Feedback und Unterstützung

- Funktionswünsche und Fehlerberichte: [GitHub Issues](https://github.com/MRTangwin8/XueHang/issues)
- Hilfe bei der Bereitstellung: [mrtangwin8@gmail.com](mailto:mrtangwin8@gmail.com)
