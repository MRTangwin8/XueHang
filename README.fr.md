[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · [Español](README.es.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

# XueHang · Plateforme de gestion pédagogique

Importez la liste Excel de votre école en conservant les matricules. Les enseignants font l’appel sur leur téléphone. En fin de mois, le secrétariat ne vérifie que les oublis et les cas particuliers. Si un élève passe en classe B en juin, le relevé validé de mai indique toujours ses présences et absences en classe A, cours par cours.

XueHang v1.8.0 associe un CRM pour les admissions à des outils de gestion pédagogique. Il s’adresse aux écoles de japonais, aux établissements qui préparent à l’entrée dans le supérieur, aux universités et aux écoles professionnelles. Du premier renseignement au règlement des frais, en passant par l’inscription et les cours, conseillers, personnel de scolarité et enseignants travaillent sur le même dossier.

**Logiciel libre hébergé par l’établissement** · **Interface en 8 langues** · **Sur téléphone et ordinateur**

L’établissement ne paie pas de licence pour son propre usage. Il prend en charge le serveur et la maintenance courante. Les données restent dans l’environnement qu’il a mis en place. Avec les données de démonstration, vous pouvez consulter l’emploi du temps et les pièces comptables dès la première connexion. Pour passer en production, importez par lots vos [listes d’élèves existantes](docs/快速上手.en.md#existing-student-rosters) au format Excel. Dans les captures d’écran, les noms des personnes et des classes proviennent des données de démonstration en chinois.

[Essayer XueHang](#essayer-xuehang) · [Guide de prise en main par métier (en anglais)](docs/快速上手.en.md)

![Le Centre d’information regroupe les impayés, les alertes concernant les élèves, les notes à valider et les demandes de rémunération](docs/screenshots/en/start-office.png)

## Des situations qui vous sont familières

**« On en a déjà parlé la semaine dernière. » Le conseiller cherche encore dans WeChat et Excel.** Dans « Mes clients », cliquez sur le nom de la personne pour retrouver les échanges précédents et la date du prochain rappel. Si elle souhaite s’inscrire, cliquez sur « Inscrire comme élève ». Les renseignements déjà saisis sont repris dans le formulaire.

**Il faut changer de salle pour mercredi prochain.** Dans « Semaine », cliquez sur le cours, puis sur « Modifier la séance ». Pour un cours récurrent, choisissez « Cette séance uniquement » et changez de salle. Si l’établissement a activé « Notifications de changement de planning », cochez « Prévenir les élèves et les enseignants » avant d’enregistrer. Les personnes concernées recevront une notification dans XueHang.

![Vue hebdomadaire des cours collectifs et individuels par créneau, avec filtres par enseignant, cours collectif ou salle](docs/screenshots/en/start-week.png)

**Un élève travaille dans deux commerces. Pris séparément, aucun des deux emplois ne dépasse la limite horaire.** Dans « Heures de travail à temps partiel », vérifiez la 資格外活動許可, l’autorisation qui permet aux élèves étrangers de travailler dans les limites prévues, et consultez le total déclaré pour tous les employeurs. Pour les titulaires du statut de séjour « élève » (留学) au Japon, le système vérifie par défaut si le cumul dépasse 28 heures sur toute période de 7 jours consécutifs en période de cours. Une fois les longues périodes de vacances prévues par le règlement de l’établissement saisies dans « Grandes vacances », les heures sont aussi contrôlées par jour pour ces périodes.

**La date de dépôt approche. À qui manque-t-il encore des pièces ?** Avant de demander le certificat d’éligibilité au séjour au Japon (COE), ouvrez « Candidats » et sélectionnez la rentrée pour examiner les demandes d’admission (出願). Les pièces « À fournir » et « À corriger » sont distinctes. Cliquez sur un nom pour les vérifier une à une. C’est à l’établissement de déposer les dossiers auprès des services de l’immigration, puis d’en consigner l’avancement dans XueHang.

**En fin de mois, il faut recompter les heures de chaque enseignant.** Si vous activez « Créer automatiquement les demandes de paiement après les cours », la confirmation d’une séance génère une demande pour l’enseignant selon les règles de rémunération. Si l’enseignant a déjà déclaré la séance, le système ne crée pas de doublon. En cas de modification d’heures déjà approuvées, seul l’écart fait l’objet d’une nouvelle demande de validation.

## Une journée selon votre métier

Dépliez la rubrique qui vous concerne pour voir les écrans de démonstration. Pour suivre les étapes, consultez le [guide de prise en main (en anglais)](docs/快速上手.en.md).

<details>
<summary>Conseiller commercial · Qui rappeler en premier ? À qui proposer un cours d’essai ?</summary>

Dans « Clients → Suivi des inscriptions », commencez par les rappels en retard, signalés en rouge.<br>
Pour un élève qui hésite encore, cliquez sur « Réserver un cours d’essai », puis, après le cours, sur « Saisir le résultat de l’essai ».<br>
Une fois l’inscription effectuée, vous retrouverez le dossier de l’élève depuis sa fiche client.

![Suivi des inscriptions : étape, conseiller, prochain rappel et actions pour le cours d’essai](docs/screenshots/en/start-pipeline.png)

</details>

<details>
<summary>Scolarité · Intégrer les nouveaux élèves et préparer les cours de la semaine prochaine</summary>

Dans « Gestion des cours collectifs », cliquez sur « Élève » et vérifiez que les nouveaux élèves figurent sur la liste.<br>
Dans « Emploi du temps », passez à « Par salle ». Vérifiez les capacités et les disponibilités, puis cliquez sur un créneau libre pour y placer un cours.<br>
Après un changement de dernière minute, revenez à « Semaine » pour vérifier l’heure et la salle.

![Créneaux libres et occupés pour une journée, avec la capacité de chaque salle à gauche](docs/screenshots/en/start-rooms.png)

</details>

<details>
<summary>Enseignant · Retrouver la séance sur son téléphone avant d’entrer en classe</summary>

Dans « Mes cours du jour », touchez « Voir la séance ». Pour un cours collectif, vous pouvez y faire l’appel.<br>
Après le cours, renseignez le compte rendu puis, si vous en avez le droit, touchez « Confirmer que le cours a eu lieu ».<br>
Reprenez ensuite vos corrections depuis « Devoirs à corriger » sur la page d’accueil.

<img src="docs/screenshots/en/start-teacher.png" alt="Accueil de l’enseignant sur téléphone : prochain cours, nombre d’élèves pour lesquels l’appel a été fait et devoirs à corriger" width="300">

</details>

<details>
<summary>Comptabilité · À quelle échéance correspond ce virement ?</summary>

Dans « Documents de facturation des frais de scolarité → Registre des pièces », recherchez la demande de paiement (請求書) adressée par l’établissement à l’élève.<br>
Dans cet exemple, la deuxième échéance est de 9 000 CNY. Cliquez sur « Enregistrer un paiement » pour reprendre le solde dû à cette échéance. Le paiement couvre d’abord les échéances antérieures impayées, dans l’ordre des dates d’échéance.<br>
Après vérification du relevé bancaire, cliquez sur « Enregistrer et émettre un reçu ». Vérifiez le nom du destinataire, puis cliquez sur « Confirmer l’émission ». C’est à cette étape que le reçu (領収書), qui atteste le paiement, est généré.

![Le registre contient une demande de paiement de 9 000 CNY pour la deuxième échéance et des pièces en yens](docs/screenshots/en/start-ledger.png)

</details>

<details>
<summary>Admissions et séjour · Relancer les candidats, puis surveiller les dates d’expiration</summary>

Dans « Procédure d’admission », choisissez la rentrée et activez « À traiter uniquement » pour voir qui relancer.<br>
Si une pièce ne convient pas, précisez les corrections à apporter. Le candidat peut renvoyer la pièce via le lien de dépôt.<br>
Après l’inscription, vérifiez dans « Statuts et dates de fin de séjour » le statut de séjour au Japon, sa date d’expiration et le taux de présence de l’élève.

![Liste des candidats avec état des pièces, prochaine étape, prochaine échéance et personne chargée du dossier](docs/screenshots/en/start-intake.png)

</details>

<details>
<summary>Scolarité universitaire · Le cours est complet. À quel rang l’élève est-il sur la liste d’attente ?</summary>

Dans « Gestion des inscriptions », consultez « Inscrits / capacité » et le nombre de personnes en attente.<br>
Ouvrez « Liste des inscriptions » pour retrouver un élève, puis « Historique des inscriptions » pour vérifier les changements.<br>
En fin de semestre, les résultats de chaque matière ne sont visibles dans « Mes notes » qu’après validation.

![Les deux places du cours de présentation des projets de recherche sont prises et une personne est sur liste d’attente](docs/screenshots/en/start-registration.png)

</details>

<details>
<summary>Direction · Quels points vérifier aujourd’hui avec les responsables ?</summary>

Dans le « Centre d’information », cliquez sur « Commandes en retard » pour repérer les paiements manquants.<br>
Après avoir consulté « Suivi du statut de séjour », ouvrez « Heures de travail à temps partiel » pour voir les alertes à traiter.<br>
Dans l’exemple, un élève a déclaré 30 heures sur 7 jours consécutifs. Vous pouvez demander à son enseignant référent de vérifier les horaires déclarés.

![État des autorisations, maximum d’heures sur sept jours consécutifs et alertes à traiter](docs/screenshots/en/start-hours.png)

</details>

<details>
<summary>Scolarité｜L’assiduité du mois est-elle prête pour la direction ?</summary>

Le bandeau indique le nombre de cours où il manque des présences. Complétez-les d’abord.<br>
Les étudiants les moins assidus apparaissent en premier ; ouvrez une ligne pour voir chaque cours.<br>
Une fois le mois confirmé, les saisies tardives et les changements de classe ne modifient plus les chiffres. Pour corriger, indiquez un motif et créez une nouvelle version.

![Confirmation mensuelle avec 122 étudiants, 4 cours incomplets et les taux les plus bas en premier (interface en anglais)](docs/screenshots/en/attendance-month.png)

</details>

<details>
<summary>Élève · Dans quelle salle aller et que rendre après le cours ?</summary>

Sur la page d’accueil de votre téléphone, vérifiez la salle, le nom de l’enseignant et l’heure du prochain cours.<br>
Quand l’enseignant ouvre l’émargement, saisissez le code du cours ou scannez le code QR. L’heure de votre pointage s’affiche sur la page d’accueil.<br>
Touchez « Devoirs » en bas de l’écran pour déposer un fichier. Revenez-y ensuite pour consulter la correction.

<img src="docs/screenshots/en/start-student.png" alt="Accueil de l’élève : cours du jour, devoirs à rendre prochainement et tâches en attente" width="300">

</details>

<details>
<summary>Parent ou responsable légal · Suivre la scolarité de son enfant sans utiliser son compte</summary>

Ouvrez le lien envoyé par l’établissement par e-mail. Il donne un accès temporaire en lecture seule.<br>
Selon les informations partagées, vous pouvez consulter le taux de présence mensuel, les résultats publiés et le résumé du bilan pédagogique.<br>
L’écran ci-dessous montre les réglages côté élève. Désactiver le partage des présences ou des résultats d’examen masque également l’intégralité du bilan.

<img src="docs/screenshots/en/start-sharing.png" alt="Réglages de partage avec les responsables légaux : présences, résultats d’examen, bilan pédagogique et informations sur le séjour" width="300">

</details>

## Quel modèle choisir pour votre établissement ?

À l’installation, choisissez l’un des 10 modèles et vérifiez les « Fonctionnalités recommandées » selon vos besoins. Vous retrouverez les types d’examens, les modèles de notes et les champs des fiches dans « Paramètres système → Paramètres des notes et des fiches ».

| Établissement | Modèle à choisir | Pour commencer |
|---|---|---|
| École de japonais | École de japonais | Candidatures, séjour, heures de travail à temps partiel, documents de scolarité, vérification des oublis d’appel, validation et correction des relevés mensuels de présence |
| Préparation à l’entrée dans le supérieur | École préparatoire pour le Japon | Examens blancs de l’EJU, vœux, écrits de candidature, entretiens, heures de cours VIP |
| Université ou école professionnelle | Université / école professionnelle | Scolarité par semestre, séjour, documents de scolarité |

Autres modèles : Centre de soutien scolaire (Japon), Centre de soutien scolaire (Chine), École de langues, Études en Europe et en Amérique du Nord, École d’art et de musique, Formation et certifications professionnelles et Centre de formation général (simplifié).

Par défaut, les admissions, le suivi du séjour, le suivi des heures de travail, la scolarité par semestre, les demandes de paiement et reçus ainsi que le bulletin aux responsables sont désactivés. **L’assistant d’installation présélectionne les fonctionnalités recommandées par le modèle.** Vous pouvez les décocher. Les données de démonstration activent les six fonctionnalités. Pour les modifier ensuite, ouvrez « Paramètres système → Règles métier ». Activez le suivi du séjour avant celui des heures de travail. Les modèles se gèrent dans « Paramètres des notes et des fiches → Modèles sectoriels ».

## Essayer XueHang

Demandez à la personne chargée du déploiement d’installer Git, Docker et Docker Compose, puis de démarrer Docker. Dans un terminal Bash (Git Bash sous Windows), exécutez :

```bash
git clone https://github.com/MRTangwin8/XueHang.git
cd XueHang
./deploy.sh
```

1. Notez le code d’installation affiché dans le terminal. Sur le même ordinateur, ouvrez `http://localhost:8080`. Pour retrouver le code, exécutez `./deploy.sh token`.
2. Saisissez le code et cliquez sur « OK » une fois les vérifications de l’environnement réussies. Pour l’essai, choisissez SQLite et cliquez sur « Tester la connexion ». Attendez que la connexion soit établie avant de cliquer sur « Suivant ». Si des tables existent déjà, choisissez une base vide. Vider les tables supprimerait les données existantes.
3. Renseignez « Site et campus », choisissez un modèle et vérifiez les « Fonctionnalités recommandées ». À l’étape suivante, créez le compte administrateur, cochez « Importer les données de démonstration » et cliquez sur « Lancer l’installation ». La base de démonstration utilise 4 campus prédéfinis à la place du campus saisi et contient déjà 10 enseignants et 20 élèves.
4. Connectez-vous avec le compte administrateur que vous venez de créer. Cliquez sur « Voir le planning » pour consulter un cours collectif. Ouvrez ensuite « Gestion des élèves → Commandes et paiements → Documents de facturation des frais de scolarité → Registre des pièces ». Recherchez le matricule `S2026016` pour retrouver la demande de paiement de 9 000 CNY correspondant à la deuxième échéance.

**Essayer un autre rôle.** L’assistant remplace le compte de démonstration `admin` par le compte administrateur que vous avez créé. Les autres comptes de démonstration restent actifs et reçoivent par défaut des mots de passe aléatoires. L’option « Conserver les mots de passe publics de démonstration », réservée aux sites de démonstration publics, est décochée par défaut. Si vous la cochez, les comptes en lecture seule pourront aussi essayer de planifier des cours et les cours collectifs seront automatiquement reconduits chaque semaine.

| Accès | Comptes de démonstration | Obtenir un mot de passe |
|---|---|---|
| Accueil du personnel | Scolarité (教务) `jw01` à `jw02`, conseillers (市场销售) `sales01` à `sales02` | Sur ordinateur, ouvrez « Paramètres système → Comptes et rôles → Comptes du personnel », puis « Plus → Réinitialiser le mot de passe » et définissez un nouveau mot de passe. |
| Accueil du personnel | Enseignants (教师) `t01` à `t10`, secrétariat (事务) `sw01`, administrateur en lecture seule (只读管理员) `demo` | Même procédure. |
| Portail des élèves `/portal` | `S2026001` à `S2026020` | Dans la fiche de l’élève, cliquez sur « Plus → Réinitialiser le mot de passe du portail » et conservez le mot de passe généré. |

Par défaut, le service n’est accessible que depuis la machine locale. Si la page d’accueil ne s’ouvre pas, demandez à la personne chargée du déploiement de consulter les journaux de démarrage avec `./deploy.sh logs`. Pour un essai sur téléphone, configurez un proxy inverse et HTTPS en suivant le [guide de déploiement (en chinois)](docs/部署指南.md). Pour la production, faites une installation distincte sur une base vide, sans données de démonstration, puis suivez la [liste de contrôle du premier jour (en anglais)](docs/快速上手.en.md#first-day-checklist).

## Fonctionnalités

| Domaine | Ce que vous pouvez faire dans XueHang |
|---|---|
| Recrutement et inscriptions | Détecter les doublons, organiser les rappels et les essais, transférer des dossiers clients, gérer les forfaits, les échéances et les renouvellements |
| Scolarité et enseignement | Gérer les cours collectifs, réserver des cours VIP, repérer les conflits, faire l’appel, gérer les devoirs, les tests et les rattrapages |
| Orientation et admissions | Suivre les vœux, corriger les écrits de candidature, réserver des entretiens, demander des corrections et suivre les dossiers de COE |
| Parcours et crédits | Gérer les inscriptions aux cours, les listes d’attente et les tirages au sort, éditer les relevés de notes, vérifier les conditions d’obtention du diplôme et délivrer des attestations |
| Comptabilité et personnel | Enregistrer les encaissements et remboursements, émettre les pièces comptables, définir les règles de rémunération et valider les demandes |
| Relations avec les familles | Envoyer des notifications internes et des rappels par e-mail, préparer les bilans pédagogiques et les bulletins aux responsables |

L’interface est disponible en chinois simplifié, japonais, anglais, français, espagnol, russe, portugais du Brésil et allemand. Le texte des annonces rédigées par l’établissement n’est pas traduit automatiquement.

## Données et sécurité

L’établissement héberge XueHang. Les données sont conservées dans la base qu’il configure et les fichiers déposés sont stockés sur le serveur de déploiement. Les droits sont attribués par fonction. L’accès peut se limiter aux données de l’utilisateur, à celles de son campus ou s’étendre à toutes les données. Pour les personnes qui travaillent sur plusieurs campus, vous pouvez préciser lesquels elles gèrent. Les administrateurs peuvent consulter le « Journal d’activité ».

Avec Docker, exécutez `./deploy.sh backup` en dehors des cours. Le service s’interrompt brièvement pendant la sauvegarde. Copiez sur un autre appareil l’archive créée dans `backups/`. Elle contient la configuration, les fichiers déposés et la base SQLite locale. Les bases externes MySQL, MariaDB ou PostgreSQL doivent être sauvegardées séparément.

XueHang permet de suivre les démarches **sans connexion au système de dépôt des services de l’immigration**. Les alertes sur le temps de travail reposent sur les horaires déclarés. Le personnel vérifie puis enregistre les paiements et les remboursements. **XueHang ne propose ni paiement en ligne ni remboursement automatique.** Les rappels par e-mail nécessitent une configuration SMTP. Avant de créer un lien de dépôt ou un lien pour les responsables légaux, enregistrez « Adresse du système » dans « Paramètres e-mail (SMTP) ».

## Documentation

- Prise en main : [Guide de démarrage (en anglais)](docs/快速上手.en.md) · [Guide d’utilisation (en chinois)](docs/使用指南.md) · [Présentation des fonctionnalités (en chinois)](docs/功能介绍.md)
- Installation et maintenance : [Déploiement (en chinois)](docs/部署指南.md) · [Mise à niveau (en chinois)](docs/升级说明.md) · [Sécurité (en chinois)](docs/安全说明.md)
- Contributions : [Conventions de développement (en chinois)](docs/开发约定.md) · [Conventions i18n (en chinois)](docs/i18n约定.md) · [Licences tierces (en chinois)](docs/第三方许可.md)

## Technologies et contributions

| Composant | Technologies |
|---|---|
| Environnement | Node.js 22.x à partir de 22.12, ou version 24 ou ultérieure. Workspaces npm, TypeScript |
| Serveur `server/` | Fastify 5, Prisma 7 (schéma réparti sur plusieurs fichiers et adaptateurs de pilotes), Zod 4, JWT, bcrypt, Nodemailer |
| Base de données | SQLite (par défaut), MySQL / MariaDB, PostgreSQL |
| Interface `web/` | Vue 3, Vite 8, Element Plus, Pinia, Vue Router, vue-i18n 11 |
| Export | ExcelJS |
| Droits et vérifications | 70 autorisations, 41 scripts de vérification (`scripts/check-*.mts`) |

À la racine du dépôt, exécutez `npm install`, puis lancez `npm run dev:server` et `npm run dev:web` dans deux terminaux distincts. Si la base de données n’est pas encore configurée, ouvrez `http://localhost:5173` et suivez l’assistant d’installation. Le portail des élèves se trouve à l’adresse `/portal`.

Vous pouvez [signaler un problème ou proposer une fonctionnalité](https://github.com/MRTangwin8/XueHang/issues). Pour un problème, précisez la version, votre rôle, les étapes suivies et le résultat obtenu.

Pour de l’aide au déploiement, écrivez à [mrtangwin8@gmail.com](mailto:mrtangwin8@gmail.com).

## Licence

XueHang est distribué sous [licence Apache 2.0](LICENSE). Les mentions de droits d’auteur et les informations relatives aux tiers figurent dans [NOTICE](NOTICE).
