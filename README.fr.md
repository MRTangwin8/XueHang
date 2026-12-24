[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · [Español](README.es.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

# XueHang · Plateforme de gestion pédagogique

CRM et logiciel libre de gestion pédagogique pour les écoles de japonais, les centres de préparation aux examens, le soutien scolaire et la formation professionnelle. Les équipes suivent chaque dossier du premier contact à la publication des notes. Sur mobile, les élèves consultent leur emploi du temps, rendent leurs devoirs et déposent leurs demandes.

Préparation aux examens au Japon (par défaut), soutien scolaire en Chine, langues et modèle général allégé. Adaptez examens, certificats, matières, champs et listes. Un nouvel import conserve les données existantes. Importez aussi les matières enseignées en un clic et modifiez-les ensuite.

Guides en chinois : [Fonctionnalités](docs/功能介绍.md) · [Utilisation](docs/使用指南.md) · [Déploiement](docs/部署指南.md)

![Tableau de bord](docs/screenshots/en/dashboard.png)

## Points forts

Les fonctions suivantes sont désactivées par défaut. Activez-les séparément dans « Règles métier » : **Activer la scolarité par période** · **Activer le suivi des séjours** · **Suivre les heures de travail à temps partiel** · **Activer les factures et reçus** · **Activer le bulletin**. Les notifications LINE s’activent dans « Paramètres des notifications LINE ».

- **Modèles sectoriels** — Dix modèles sont proposés à l’installation : préparation aux examens au Japon, école de japonais, université ou école professionnelle, soutien scolaire au Japon, soutien scolaire en Chine, école de langues, études en Europe et en Amérique du Nord, art et musique, formation professionnelle et modèle général allégé. Vous pouvez réimporter un modèle à tout moment et activer à cette occasion les fonctions recommandées, comme le suivi des séjours ou la gestion de la scolarité par période.
- **Gestion des notes** — Créez des examens mensuels, blancs, de mi-parcours ou de fin de période à partir de modèles par matière. Collez les notes depuis Excel, calculez le résultat par somme ou moyenne ou saisissez-le, puis consultez rangs, moyennes, taux de réussite et distribution. Exportez vers Excel, publiez les résultats et suivez les courbes individuelles.
- **Examens et certificats** — Définissez niveaux, barèmes, matières, nombre de sessions et mois fixes pour le JLPT, l’EJU, l’IELTS (moyenne), le TOEFL, le Zhongkao, le Gaokao ou le CET.
- **Dossiers personnalisés** — Rendez chaque champ visible ou obligatoire et modifiez son intitulé, par exemple « Niveau d’études » en « Classe » ou « École de langues » en « Établissement actuel ».
- **Du premier contact à l’inscription** — Prenez en charge un prospect du vivier commun et suivez les échanges, le dossier, les forfaits, les règlements et les remboursements.
- **Réservation des salles** — Répétez un cours chaque semaine ou toutes les quelques semaines en évitant les jours fériés. Le calendrier commun aux groupes, cours particuliers (VIP) et autres réservations détecte les conflits de salle, d’enseignant et d’élève.
- **Avis de changement et abonnement au calendrier** — Élèves et enseignants sont prévenus des cours ajoutés, déplacés ou annulés, les changements liés étant réunis en un seul message. L’emploi du temps peut être ajouté à Google, Outlook ou Apple Calendar.
- **Décompte des heures** — Distinguez le total, les heures confirmées, en attente et restantes des cours particuliers. L’élève confirme lui-même ou l’école active la confirmation automatique après le cours.
- **Services pédagogiques** — Appel, rendez-vous de conseil et entretiens, correction de documents, facturation des impressions, annonces et ressources à télécharger.
- **Devoirs par séance** — Joignez des fichiers, fixez une échéance et choisissez de noter ou non. Les élèves rendent texte, photos, PDF ou audio. Commentez, notez, renvoyez une photo annotée ou demandez une nouvelle version. Toutes sont conservées. Relances manuelles et automatiques avant échéance ; devoirs, réponses rédigées et documents à corriger sont regroupés.
- **Contenu des cours** — Créez des unités à partir des séances et répartissez supports, vidéos externes, textes, tests et devoirs avant, pendant et après le cours. Programmez la publication, copiez vers une autre classe, vérifiez les consultations et transférez les notes des devoirs. Les élèves y accèdent dans « Mes cours ».
- **Alertes et suivi** — Le référent peut acquitter les alertes configurables pour absences consécutives, retards de remise ou faible assiduité. Les absences autorisées, appels non faits et dispenses sont exclus. Consultez sur 30 ou 90 jours les présences, devoirs, résultats des tests, notions à revoir, heures VIP restantes et suites de l’entretien.
- **Pointage autonome** — Projetez un code renouvelé toutes les 30 secondes et un QR code. La saisie ou le scan remplit la feuille d’appel. Les appareils partagés sont signalés, le réseau peut être limité à celui de l’école et les corrections sont tracées.
- **Banque de questions et tests** — Choix simple ou multiple, vrai/faux, classement, textes à trous et réponses rédigées corrigées par l’enseignant, avec textes et sons communs. Import Excel ou JSON de l’outil de vocabulaire EJU, tirage fixe ou aléatoire, écoutes limitées, attribution par classe ou élève. Carnet d’erreurs, entraînement libre, tests publics avec création facultative de prospects, correction automatique, export Excel et transfert des notes. L’analyse indique difficulté, discrimination, répartition des choix, fiabilité KR-20 et signale les corrigés douteux et distracteurs trop attractifs.
- **Rémunération automatique** — La confirmation du cours génère une demande par heure, séance ou effectif, à tarif fixe ou selon un multiple du taux personnel. Cumulez les majorations de week-end, jours fériés et soirée sur la durée prévue ou pointée. Modifications et annulations entraînent un recalcul ou un ajustement, validable en lot après filtrage. Transport par jour.
- **Droits d’accès** — Définissez par fonction la portée personnelle, par site ou globale, avec des sites supplémentaires par compte. La scolarité planifie les groupes par défaut. Consultation, saisie, publication et gestion des notes sont distinctes. Chaque valideur a son périmètre de paie. Un administrateur en lecture seule convient aux démos et audits.
- **Emploi du temps des élèves** — Vues hebdomadaire et mensuelle des groupes et cours particuliers avec salle, enseignant, présence et notes de séance. Les élèves confirment directement les heures individuelles terminées.
- **Deux portails** — Accès distincts pour le personnel et les élèves, adaptés aux mobiles et disponibles en huit langues.
- **Déploiement** — Image Docker, script d’installation et assistant web pour SQLite, MySQL, MariaDB ou PostgreSQL. SMTP relaie les notifications et permet de réinitialiser les mots de passe.
- **Du premier contact au renouvellement** — Le tableau des admissions regroupe les prospects par étape. Le calendrier facilite les relances, la réservation de cours d’essai et le suivi des retours. Après inscription, suivez les heures de cours particuliers restantes, les renouvellements, les échéances et les impayés.
- **Cours et rattrapage** — Les enseignants organisent ressources, devoirs et tests par unité et programment des annonces pour la classe. Les absents retrouvent les contenus publiés, les devoirs et les liens vidéo dans un dossier de rattrapage. Le terminer ne modifie pas le relevé de présence.
- **Exercices avec correction immédiate** — Les élèves vérifient chaque réponse à correction automatique et lisent l’explication. La réponse est alors verrouillée. Ces exercices ne comptent pas dans le carnet de notes. Pour les tests notés, adaptez la durée et les tentatives par élève et analysez difficulté, pouvoir discriminant et répartition des réponses.
- **Carnet de notes et bilans bilingues** — Pondérez tests, devoirs, examens, assiduité et notes saisies manuellement par catégorie. Toute rectification doit être justifiée. Publiez pour les élèves un bilan couvrant la période choisie, en une ou deux langues.
- **Scolarité par période** — Définissez périodes, créneaux, emplois du temps et descriptifs de cours. Gérez les inscriptions par ordre d’arrivée ou tirage au sort, avec liste d’attente. Après validation des notes par la scolarité, vérifiez la moyenne pondérée (GPA) et les crédits requis, puis délivrez les relevés en chinois, japonais ou anglais.
- **Demandes** — Formulaires personnalisés, pièces jointes, validation en une ou deux étapes, retour pour complément et téléchargement du résultat. Indépendant de la scolarité par période.
- **Candidatures au Japon** — Classez les vœux par établissement et session, vérifiez pièces et échéances et consignez les retours des épreuves et entretiens. Distinguez le nombre de candidats admis du nombre d’admissions. Chaque élève peut uniquement consulter son propre suivi.
- **Import en masse** — Importez depuis Excel les prospects, les fiches de base des élèves et les notes provisoires de période.
- **Suivi des séjours dans les écoles de japonais** — Dans « Liste des séjours », vérifiez le statut de séjour, sa date d’expiration et l’autorisation d’exercer une activité hors statut. Recevez des rappels successifs, calculez l’assiduité en unités de cours, suivez les baisses durables et exportez trois tableaux Excel en japonais et chinois.
- **Factures et reçus** — Émettez les factures en série par commande, échéance ou classe et délivrez un reçu pour chaque paiement. Imprimez en japonais, en chinois ou en anglais et personnalisez le destinataire, le sceau, les coordonnées bancaires et l’affichage des taxes. Les élèves reçoivent un rappel automatique avant chaque échéance et une relance en cas de retard.
- **Heures de travail à temps partiel** — Les élèves déclarent leurs services. Les enseignants sont avertis si le cumul de tous les emplois dépasse 28 h sur 7 jours glissants ou 8 h par jour pendant les grandes vacances, ou si l’élève n’a pas d’autorisation de travail valide.
- **Notifications LINE** — Une fois leur compte LINE associé, les membres du personnel et les élèves reçoivent aussi les notifications internes sur LINE. Pour les notes, les frais de scolarité et les autres sujets sensibles, seuls la catégorie et le lien de connexion s’affichent.
- **Suivi du volume horaire** — Consultez les unités de cours de chaque classe par année scolaire, semaine ou mois. Repérez les manques dès la préparation des emplois du temps en vous référant aux seuils fixés pour les écoles de japonais agréées : 760 unités de cours et 35 semaines de cours par an.
- **Bulletin aux responsables** — Enregistrez jusqu’à trois responsables par élève. Envoyez par courriel des liens temporaires en lecture seule, sans compte. Le bulletin mensuel et la page respectent les choix de confidentialité. L’école peut autoriser les mineurs à refuser le partage.

## Captures d’écran

| Réservation des salles | Semaine |
|---|---|
| ![Réservation des salles](docs/screenshots/en/schedule-board.png) | ![Semaine](docs/screenshots/en/schedule-week.png) |

| Saisie des notes | Statistiques |
|---|---|
| ![Saisie des notes](docs/screenshots/en/grades-entry.png) | ![Statistiques](docs/screenshots/en/grades-stats.png) |

| Évolution des notes | Examens et certificats |
|---|---|
| ![Évolution des notes](docs/screenshots/en/student-grades.png) | ![Examens et certificats](docs/screenshots/en/student-form.png) |

| Modèles sectoriels | Types d’examen |
|---|---|
| ![Modèles sectoriels](docs/screenshots/en/settings-presets.png) | ![Types d’examen](docs/screenshots/en/settings-exams.png) |

| Prospects | Rapports CRM |
|---|---|
| ![Prospects](docs/screenshots/en/crm-customers.png) | ![Rapports CRM](docs/screenshots/en/crm-stats.png) |

| Fiche élève | Commandes |
|---|---|
| ![Fiche élève](docs/screenshots/en/student-detail.png) | ![Commandes](docs/screenshots/en/orders.png) |

| Mon emploi du temps | Accueil élève |
|---|---|
| ![Mon emploi du temps](docs/screenshots/en/portal-timetable.png) | ![Accueil élève](docs/screenshots/en/portal-home.png) |

| Planning | Recherche globale |
|---|---|
| ![Planning](docs/screenshots/en/timetable.png) | ![Recherche globale](docs/screenshots/en/global-search.png) |

| Devise | Sites gérés |
|---|---|
| ![Devise](docs/screenshots/en/rules-currency.png) | ![Sites gérés](docs/screenshots/en/user-managed-campuses.png) |

| Interface anglaise | Interface japonaise |
|---|---|
| ![Interface anglaise](docs/screenshots/en-grades-stats.png) | ![Interface japonaise](docs/screenshots/ja-settings-presets.png) |

<p align="center">
  <img src="docs/screenshots/en/mobile-portal-timetable.png" alt="Planning mobile" width="260" />
  <img src="docs/screenshots/en/mobile-portal-grades.png" alt="Notes sur mobile" width="260" />
  <img src="docs/screenshots/en/mobile-board.png" alt="Salles sur mobile" width="260" />
</p>

| Test | Rémunération |
|---|---|
| ![Test](docs/screenshots/en/quiz-player.png) | ![Rémunération](docs/screenshots/en/wage-rules.png) |

| Devoirs rendus | Correction |
|---|---|
| ![Devoirs rendus](docs/screenshots/en/hw-detail.png) | ![Correction](docs/screenshots/en/hw-grade.png) |

| Contenu du cours | Mes cours |
|---|---|
| ![Contenu du cours](docs/screenshots/en/course-space.png) | ![Mes cours](docs/screenshots/en/portal-course.png) |

| Alertes élèves | Pointage autonome |
|---|---|
| ![Alertes élèves](docs/screenshots/en/alerts.png) | ![Pointage autonome](docs/screenshots/en/checkin-dialog.png) |

## Aperçu des fonctions

| Module | Fonctions |
|---|---|
| Centre d’information | Annonces et fichiers récents, tâches par rôle, cours et rendez-vous du jour, rapports quotidiens individuels et collectifs |
| CRM | Prospects personnels, partagés et globaux, suivi, canaux, partenaires, statistiques et classement |
| Élèves | Inscriptions, élèves suivis ou tous, dossiers, examens, certificats, admissions, notes, commandes, paiements, remboursements, cours et forfaits |
| Scolarité | Réservation des salles, emploi du temps mensuel, cours récurrents, cours particuliers et collectifs, salles |
| Espace enseignant | Annonces, planning, élèves suivis, comptes rendus, ressources et demandes de rémunération |
| Services pédagogiques | Appel, réservation et suivi des consultations et entretiens, relecture, impressions, annonces et fichiers |
| Devoirs | Par séance ou classe, liste des remises, notation, nouvelle remise, relances, échéances, file de correction et transfert des notes |
| Contenu des cours | Unités avant, pendant et après la séance, génération, publication programmée ou groupée, consultations, rappels et copie entre classes |
| Alertes et pointage | Absences répétées, retards et assiduité, acquittement, suivi individuel, projection du code et du QR, appareil partagé, restriction IP et historique |
| Aménagements des tests | Report individuel de l’échéance, essais et durée supplémentaires |
| Apprentissage | Correction par question, rattrapage, annonces programmées par classe et bilans en une ou deux langues |
| Carnet de notes | Tests, devoirs, examens, assiduité et saisies pondérés par catégorie, dispenses, ajustements tracés et publication |
| Périodes et inscriptions (désactivées par défaut) | Créneaux, catalogue, horaires, inscriptions, attente, tirage au sort, notes, GPA, conditions de diplôme et relevés en chinois, japonais ou anglais |
| Demandes | Formulaires personnalisés, pièces jointes, validation en une ou deux étapes, retour pour complément et téléchargement du résultat. Indépendant de la scolarité par période. |
| Enquêtes et évaluations | Réponses anonymes ou nominatives, évaluations par classe, rappels, synthèses et ajout au CRM sur consentement pour les enquêtes publiques |
| Gestion commerciale | Étapes, rappels, cours d’essai et retours, solde VIP, renouvellements, échéanciers, impayés et totaux par devise |
| Candidatures au Japon | Établissements, sessions, vœux, pièces, calendrier, épreuves, entretiens, candidats admis et offres ; lecture seule pour les élèves |
| Import en masse | Prospects, fiches de base des élèves et notes provisoires de période depuis Excel |
| Suivi des séjours (désactivé par défaut) | Historique, échéances, assiduité par unité, appels manquants à part, entretiens de suivi et trois exports Excel chinois-japonais |
| Factures et reçus (désactivés par défaut) | Facturation en série, reçus, réémission et invalidation, registre des pièces, impression en japonais, chinois ou anglais, rappels d’échéance et consultation sur le portail élève |
| Heures de travail à temps partiel et volume horaire | Saisie des services, alertes de dépassement du plafond de 28 h et du plafond journalier des grandes vacances, déclaration mensuelle, export Excel et contrôle des unités de cours par classe |
| Notifications LINE (désactivées par défaut) | Association du compte LINE personnel, envoi par catégorie, suivi du quota et des erreurs, envoi de test |
| Bulletin aux responsables (désactivé par défaut) | Contacts, liens temporaires en lecture seule par courriel, bilan mensuel, confidentialité et règles pour les mineurs |
| Ressources humaines | Validation des rémunérations, synthèses individuelles, export Excel et périmètre de contrôle |
| Paramètres | Nom, logo, accueil, couleurs, règles, listes, modèles, examens, notes, dossiers, courriel, matricules, rôles, sites, matières et journal |
| Portail élève | Accueil, semaine ou mois en groupe et en individuel, cours, devoirs, pointage, tests, notes, heures, rendez-vous, relecture, impressions, annonces et téléchargements |

Les menus et actions dépendent des droits. Règles et limites — Guides en chinois : [Fonctionnalités](docs/功能介绍.md)

## Modèles sectoriels

| Modèle | Examens et certificats | Modèles de notes | Dossier |
|---|---|---|---|
| Préparation au Japon (par défaut) | JLPT, EJU (3 sessions, 8 matières), TOEFL, TOEIC, IELTS | Examens blancs EJU lettres/sciences et JLPT, test par matière | Dossier de candidature complet |
| École de japonais | JLPT par section, EJU, J.TEST, NAT-TEST, BJT, JFT-Basic | Examens de mi-semestre et de fin de semestre dans 6 matières, test de positionnement, examens blancs JLPT et EJU, test par matière | Ajout du niveau du groupe et du devenir des élèves (poursuite d’études ou emploi). Fonctions recommandées : admissions, suivi des séjours et des heures de travail à temps partiel, facturation |
| Université / école professionnelle | JLPT, EJU, TOEIC | Contrôle continu et examen final, théorie et pratique, test par matière | « Type d’inscription » remplace « Domaine d’études » ; ajout du devenir des diplômés. Fonctions recommandées : scolarité par période, suivi des séjours et facturation |
| Centre de soutien scolaire (Japon) | Examens d’entrée au collège et au lycée, Common Test for University Admissions, EIKEN, Kanji Kentei, Suken | Primaire : 4 matières ; collège : 5 matières ; examen blanc du lycée, test par matière | Classes du système japonais ; visa et date d’arrivée au Japon masqués. Fonctions recommandées : bulletin destiné aux parents et facturation |
| Soutien scolaire en Chine | Zhongkao, Gaokao (chinois, maths, langue étrangère, physique, chimie, biologie, politique, histoire, géographie), Cambridge English, concours | Primaire : chinois, maths, anglais ; collège : 5 matières ; lycée : sciences ou lettres ; test par matière | Classe et établissement actuel à la place du diplôme et de l’école de langues ; visa et arrivée au Japon masqués |
| École de langues | IELTS (moyenne), TOEFL (sur 120 points ou sur l’échelle de 1 à 6 introduite en 2026), TOEIC, CET-4/6, JLPT par section | Examens blancs IELTS, TOEFL, TOEIC et JLPT, test par matière | « Nom anglais » remplace la transcription en alphabet latin ; ajout du parcours et de l’objectif d’apprentissage |
| Études en Europe et en Amérique du Nord | SAT, ACT, IB, A-Level, AP, GRE, GMAT, IELTS, TOEFL, Duolingo English Test, PTE Academic | Examens blancs SAT, IELTS et TOEFL, test par matière | « Nom anglais » remplace la transcription en alphabet latin ; types de documents adaptés aux candidatures à l’étranger. Fonction recommandée : facturation |
| École d’art et de musique | Épreuve pratique d’arts plastiques, épreuve pratique de musique, concours commun d’entrée en école d’art, examen de niveau en musique, concours et expositions | Pratique artistique, pratique musicale, évaluation du portfolio, test par matière | Ajout du parcours ; visa et date d’arrivée au Japon masqués. Fonction recommandée : facturation |
| Formation et certifications professionnelles | Nissho Bookkeeping, IT Passport, Fundamental Information Technology Engineer Examination, Specified Skilled Worker (SSW) Skills Test, JFT-Basic, JLPT, TOEIC | Théorie et pratique, examens blancs Nissho Bookkeeping (Grade 2 et Grade 3), test par matière | Ajout du parcours et de l’objectif d’apprentissage. Fonction recommandée : facturation |
| Formation générale allégée | Certificats et niveaux | Théorie et pratique, test par matière | Champs courants |

L’import ne supprime aucune donnée. Les types d’examen pour lesquels des notes ont déjà été saisies conservent leurs paramètres. Seuls ceux qui ne figurent pas dans le nouveau modèle sont masqués. Les anciennes options des listes déroulantes sont conservées mais masquées. Seules les nouvelles matières sont ajoutées aux matières enseignées.

## Langues

Chinois simplifié (`zh-CN`) · Anglais (`en`) · Japonais (`ja`) · Français (`fr`) · Espagnol (`es`) · Russe (`ru`) · Portugais du Brésil (`pt`) · Allemand (`de`)

Le navigateur mémorise la langue choisie dans le sélecteur. Les examens, matières et options prédéfinis sont traduits, mais pas les libellés personnalisés, noms et annonces.

## Technologies

| Couche | Technologie |
|---|---|
| Environnement | Node.js 22+ · npm workspaces · TypeScript |
| Serveur `server/` | Fastify 5 · Prisma 7 (schéma multifichier et adaptateurs de pilotes) · Zod 4 · JWT · bcrypt · Nodemailer |
| Base de données | SQLite · MySQL / MariaDB · PostgreSQL |
| Interface `web/` | Vue 3 · Vite 8 · Element Plus · Pinia · Vue Router · vue-i18n 11 |
| Export | ExcelJS |

## Démarrage rapide

### Déploiement Docker en une commande (recommandé)

```bash
git clone https://github.com/MRTangwin8/XueHang.git
```

```bash
cd XueHang && ./deploy.sh
```

Par défaut, le service écoute uniquement en local sur le port 8080. Configurez un proxy inverse HTTPS avec Nginx ou IIS. Ouvrez le site, saisissez le code affiché dans le terminal, choisissez la base et le modèle, puis créez un administrateur. SQLite est proposé par défaut. Un serveur MySQL, MariaDB ou PostgreSQL existant convient aussi. Les fichiers persistants se trouvent dans `./data`.

Le script construit l’image, lance le service et affiche le code. Pour un essai rapide — `DIRECT=1 ./deploy.sh` → `http://server-ip:8080`.

Sauvegardez les bases externes séparément. Proxy, mises à jour, sauvegardes, démo en lecture seule et installation sans Docker — Guides en chinois : [Déploiement](docs/部署指南.md)

### Exécution depuis les sources

```bash
npm install
npm run dev:server
```

```bash
npm run dev:web
```

Node.js 24 est recommandé. Depuis la racine du dépôt, lancez le serveur et le client dans deux terminaux. Sans `DATABASE_URL`, ouvrez `http://localhost:5173/` et saisissez le code du terminal ou de `server/.install-token`. Les élèves utilisent `/portal`. Avant la mise en production, exécutez `cd web && npm run build`.

L’assistant configure la base, le site, le campus, le modèle et l’administrateur, puis active l’application dans le même processus. En production, utilisez un proxy inverse. Guides en chinois : [Déploiement](docs/部署指南.md)

### Développement local et démonstration

Pour une démo locale isolée, copiez `server/.env.example` dans `server/.env`, gardez l’URL SQLite de développement et définissez un `JWT_SECRET` aléatoire.

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Initialisez la base de démonstration à la racine du dépôt :

```bash
npm run db:generate -w server
cd server && npx prisma db push && npm run db:seed && cd ..
```

Lancez les services dans deux terminaux :

```bash
npm run dev:server
```

```bash
npm run dev:web
```

Personnel: `http://localhost:5173/` · Élèves: `http://localhost:5173/portal`

### Comptes de démonstration

| Rôle | Identifiant | Mot de passe |
|---|---|---|
| Superadministrateur | `admin` | `admin123` |
| Scolarité | `jw01` | `123456` |
| Service commercial | `sales01` | `123456` |
| Enseignant | `t01`–`t04` | `123456` |
| Secrétariat | `sw01` | `123456` |
| Administrateur en lecture seule (démo) | `demo` | `demo123456` |
| Portail élève | `S2026001`–`S2026006` | `123456` |

Ces comptes sont réservés à la base de démonstration locale créée par `npm run db:seed`. Lors de l’import des données de démo, l’assistant verrouille ces comptes. Un administrateur doit les déverrouiller et réinitialiser les mots de passe.

## Documentation

Guides en chinois :

| Document | Contenu |
|---|---|
| [Fonctionnalités](docs/功能介绍.md) | Fonctions, règles et limites |
| [Utilisation](docs/使用指南.md) | Opérations courantes pour la direction, la scolarité, les commerciaux, les enseignants, le secrétariat et les élèves |
| [Déploiement](docs/部署指南.md) | Installation, bases, compilation, proxy, sauvegardes et mise en ligne |
| [Notes de mise à jour](docs/升级说明.md) | Points à vérifier par version, contrôles après mise à jour, retour arrière et réutilisation d’une base existante |
| [Sécurité](docs/安全说明.md) | Protections, problèmes connus et contrôles avant mise en ligne |
| [Licences tierces](docs/第三方许可.md) | Audit des licences des dépendances |
| [Conventions de développement](docs/开发约定.md) · [Localisation](docs/i18n约定.md) | Arborescence, API et traduction |

## Sécurité et sauvegardes

Hachage des mots de passe, limitation des échecs de connexion, authentification JWT, contrôle des droits des API, vérification du type et de la signature des fichiers, accès authentifié aux fichiers et journal des actions. Utilisez HTTPS et un `JWT_SECRET` aléatoire robuste, désactivez les comptes de démonstration et sauvegardez la base et les fichiers déposés. Configurez SMTP pour les alertes, les liens et la réinitialisation des mots de passe. Les liens des responsables exigent aussi l’URL publique (`siteUrl`). Avant la mise en ligne — Guides en chinois : [Sécurité](docs/安全说明.md)

## Licence

[Apache License 2.0](LICENSE) · Droits d’auteur et mentions de tiers: [NOTICE](NOTICE)

## Retours et assistance

- Demandes et anomalies: [GitHub Issues](https://github.com/MRTangwin8/XueHang/issues)
- Aide au déploiement : [mrtangwin8@gmail.com](mailto:mrtangwin8@gmail.com)
