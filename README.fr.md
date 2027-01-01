[English](README.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md) · [Français](README.fr.md) · [Español](README.es.md) · [Русский](README.ru.md) · [Português](README.pt.md) · [Deutsch](README.de.md)

# XueHang · Plateforme de gestion pédagogique

XueHang est un logiciel libre de gestion des admissions et de la scolarité. Il convient aux centres de soutien scolaire, aux écoles de langues et aux organismes qui préparent les élèves aux études supérieures ou à un départ à l’étranger. Les écoles de japonais, les universités et les écoles professionnelles peuvent aussi l’utiliser. Les conseillers enregistrent les demandes de renseignements et les cours d’essai. À l’inscription, ils peuvent convertir la fiche du client en dossier d’élève. La scolarité, les enseignants et la comptabilité y consultent ensuite les informations auxquelles leur fonction leur donne accès. Version actuelle : v1.8.3.

- **Pas de frais de licence** : l’établissement ne paie pas de licence pour son propre usage.
- **Des réglages adaptés à votre établissement** : à l’installation, choisissez l’un des 10 modèles proposés. Les types d’examens, les modèles de notes et les champs des fiches sont déjà définis. Vous pourrez les modifier par la suite.
- **Sur téléphone et ordinateur** : l’interface est disponible en 8 langues.
- **Conservez les matricules existants** : utilisez « [Importer les élèves inscrits](docs/快速上手.en.md#existing-student-rosters) » pour reprendre votre liste Excel sans changer les matricules (guide en anglais).

**[Ouvrir la démo en ligne](https://xuehangcrm-test.amiya.fun/)**. Choisissez un rôle (élève, enseignant, scolarité…) et vous y êtes, sans inscription. Vous disposez de votre propre copie des données et pouvez tout modifier. Elle est supprimée après 15 minutes d’inactivité, ou au bout de 2 heures au plus. Les données de démonstration sont en chinois, mais l’interface existe en 8 langues. Ne saisissez pas de vraies données personnelles.

[Essayer XueHang](#essayer-xuehang) · [Trouver votre type d’établissement](#utilisation-par-type-détablissement) · [Guide de prise en main par métier (en anglais)](docs/快速上手.en.md)

![Le Centre d’information regroupe les impayés, les alertes concernant les élèves, les notes à valider et les demandes de rémunération](docs/screenshots/en/start-office.png)

## Avec ou sans système de gestion

Beaucoup d’établissements s’organisent avec des groupes de messagerie, Excel et des listes papier. Voici ce qui change pour les mêmes tâches :

| | Sans système de gestion | Avec XueHang |
|---|---|---|
| **Suivre une demande** | Les échanges restent dans la messagerie de chaque conseiller. Si un collègue prend le relais, il repart de zéro. | Les échanges sont enregistrés dans la fiche du client. Le collègue qui prend le relais y a accès. |
| **Modifier un cours** | Il faut vérifier si la salle et l’enseignant sont libres, corriger le planning Excel, puis prévenir chaque personne. | XueHang signale si la salle, l’enseignant ou un étudiant est déjà pris. Le planning de chacun est ensuite mis à jour. Vous pouvez aussi envoyer une notification dans l’application. |
| **Heures de cours individuels** | On coche chaque cours dans un tableau. Pour connaître le solde, il faut chercher dans les relevés. On oublie facilement qu’il est presque épuisé. | Les heures sont réservées avec le cours, puis déduites après confirmation. L’étudiant voit son solde sur son téléphone. Les soldes faibles apparaissent dans une liste. |
| **Présence aux cours collectifs** | L’appel se fait sur papier, puis est reporté dans Excel en fin de mois. Les oublis passent inaperçus. | L’enseignant fait l’appel sur son téléphone. Le taux de présence est calculé automatiquement. Les cours sans appel complet sont listés. |
| **Récupérer les devoirs** | Les devoirs se perdent dans un groupe de messagerie. Pour savoir qui n’a rien rendu, il faut remonter la conversation. | Les étudiants rendent leurs devoirs depuis leur téléphone. L’enseignant les corrige au même endroit et voit qui n’a rien rendu. Un rappel est envoyé avant la date limite. |
| **Repérer les étudiants en difficulté** | Des absences ou des devoirs manquants passent souvent inaperçus jusqu’à la fin du mois, ou jusqu’à la question d’un parent. | L’enseignant responsable est averti en cas d’absences consécutives, de devoirs non rendus ou de faible assiduité. |
| **Relancer les paiements** | On compare les relevés bancaires et les tableaux pour trouver les impayés, puis on écrit à chacun. | Une fois les échéances définies, on voit qui doit quelle somme et le nombre de jours de retard. Si les factures et reçus sont activés et visibles par les étudiants, ceux-ci reçoivent un rappel avant l’échéance. |
| **Calculer la paie des enseignants** | On compte les cours un par un en fin de mois. | Définissez les règles de paie et activez la création automatique des demandes. Chaque cours confirmé en génère une. Il reste à les vérifier en fin de mois. |

![Vue hebdomadaire des cours collectifs et individuels par créneau, avec filtres par enseignant, cours collectif ou salle](docs/screenshots/en/start-week.png)

## Utilisation par type d’établissement

Les rubriques ci-dessous reprennent les modèles proposés à l’installation. Consultez celle qui correspond à votre établissement.

### Centre de soutien scolaire (Chine)

- La fiche de l’élève comporte des champs pour la classe, l’établissement, le responsable légal et le numéro de téléphone des parents. Vous pouvez préciser le type de soutien : toutes matières, une seule matière, approfondissement ou préparation aux concours.
- Les enseignants saisissent les notes des contrôles mensuels et des examens de mi-semestre et de fin de semestre. XueHang calcule la moyenne, le taux de réussite et le classement. L’établissement décide si les élèves peuvent voir leur rang.
- Les résultats du Zhongkao et du Gaokao sont enregistrés par matière dans le même dossier que les notes de l’année.

### Centre de soutien scolaire (Japon)

- Le modèle inclut les examens d’entrée au collège et au lycée ainsi que le test commun d’entrée à l’université. Vous pouvez aussi enregistrer les résultats de l’EIKEN, du Kanji Kentei et du Suken.
- Des grilles de notes sont prêtes à l’emploi pour les 4 matières du primaire, les 5 matières du collège et les examens blancs du lycée.
- Activez « Bulletin aux responsables », renseignez l’adresse e-mail des parents et cliquez sur « Envoyer le lien ». Sans créer de compte, les parents peuvent consulter les données de présence et les résultats publiés des examens internes que l’élève est autorisé à partager avec eux.

### École de langues

- Le modèle inclut l’IELTS, le TOEFL, le TOEIC, le CET-4, le CET-6 et le JLPT. Vous pouvez aussi proposer des cours de coréen, de français, d’allemand, d’espagnol ou d’autres langues.
- Le dossier conserve tous les résultats, du test de niveau à l’entrée aux examens blancs en conditions réelles. Pour l’IELTS blanc, vous notez séparément la compréhension orale, l’expression orale, la compréhension écrite et l’expression écrite. XueHang calcule la moyenne.
- Les enseignants peuvent rédiger leurs questions et composer leurs épreuves. Les élèves répondent sur leur téléphone. XueHang corrige automatiquement les questions à réponse prédéfinie.

### Études en Europe et en Amérique du Nord

- Le modèle inclut le SAT, l’ACT, les A-levels, l’IB, les AP, le GRE et le GMAT. Il comprend aussi des tests de langue comme l’IELTS et le TOEFL.
- Les élèves déposent en ligne leur lettre de motivation et les textes complémentaires demandés. Les enseignants leur renvoient les versions corrigées avec leurs commentaires.
- Vous pouvez suivre au même endroit les établissements visés, les pièces à fournir et les dates limites.

### École préparatoire pour le Japon

- Des grilles de notes sont prévues pour les examens blancs de l’EJU en lettres et en sciences. Par défaut, vous pouvez enregistrer les résultats par matière de trois sessions officielles de l’EJU au maximum par élève.
- Les vœux, les dates limites de candidature et les décisions d’admission figurent dans le même dossier.
- Les enseignants peuvent corriger les lettres de motivation en ligne. Les élèves peuvent aussi prendre rendez-vous en ligne pour un entretien blanc.

### École de japonais

- Pour chaque rentrée, vous pouvez suivre les pièces des dossiers et l’avancement des demandes de certificat d’éligibilité au séjour au Japon (COE). La liste des candidats indique pour chacun les pièces « À fournir » ou « À corriger ».
- XueHang additionne les heures de travail de l’élève chez tous ses employeurs. Une alerte signale tout dépassement du plafond. Une autre prévient de l’expiration prochaine du droit au séjour.
- Une fois validés, les taux de présence du mois restent fixes, même si un élève change de classe.
- XueHang sert uniquement à suivre les démarches. **XueHang ne peut pas faire les déclarations auprès des services de l’immigration à la place de l’établissement.**

### Université / école professionnelle

- Les places sont attribuées par ordre d’inscription, par tirage au sort ou par le service de scolarité. Dans le premier cas, une liste d’attente peut être ouverte dès que le cours est complet. En cas de désistement, la place revient à la première personne de la liste d’attente qui remplit toujours les conditions d’inscription.
- Une fois les notes de chaque matière validées par le service de scolarité, XueHang totalise les crédits et calcule la moyenne générale (GPA). Ces données servent à établir les relevés de notes et à vérifier les conditions d’obtention du diplôme.
- Le dossier garde la trace des interruptions, des reprises et des abandons d’études. Vous pouvez délivrer des certificats de scolarité et des attestations de réussite au diplôme.

### École d’art et de musique

- Vous pouvez enregistrer les épreuves pratiques, les examens de niveau en musique, les concours et les expositions.
- Les portfolios sont notés selon plusieurs critères : créativité, technique, degré de finition et expression. Vous pouvez modifier ces critères.

### Formation et certifications professionnelles

- Vous pouvez enregistrer les résultats de l’examen de comptabilité Nissho Bookkeeping et des examens d’informatique IT Passport et Fundamental Information Technology Engineer (FE). Vous pouvez aussi saisir les résultats des tests de compétences pour travailleurs qualifiés (SSW).
- Pour les évaluations internes, vous pouvez noter séparément la théorie et la pratique.

Si aucun modèle ne convient, choisissez « Centre de formation général (simplifié) ». Commencez avec quelques champs et ajoutez les vôtres. Toutes les fonctionnalités décrites ici sont accessibles à chaque type d’établissement. Après l’installation, vous pouvez les activer dans « Paramètres système ».

## Aperçu des fonctionnalités

| Activité | Fonctionnalités |
|---|---|
| Recrutement et inscriptions | Détection des fiches clients en double, rappels de suivi, réservation de cours d’essai, transfert de dossiers entre conseillers, forfaits, paiements échelonnés, renouvellements |
| Planning et cours | Cours collectifs, réservation de cours individuels, détection des conflits d’horaires, appel, devoirs, tests, envoi de supports de rattrapage aux absents |
| Orientation et examens | Vœux, correction des écrits de candidature, rendez-vous pour les entretiens, examens internes, résultats aux examens externes |
| Secrétariat des écoles de japonais | Pièces des dossiers d’admission, suivi du COE, dates de fin de séjour autorisé, heures de travail à temps partiel, validation des taux de présence |
| Scolarité et crédits | Choix des cours, listes d’attente, tirage au sort, relevés de notes, vérification des conditions d’obtention du diplôme, attestations |
| Comptabilité et personnel | Enregistrement des paiements et remboursements, demandes de paiement et reçus, règles de rémunération, contrôle des demandes de rémunération |
| Notifications et relations avec les parents | Notifications dans XueHang, rappels par e-mail, bilans pédagogiques, résumés des présences et des notes pour les parents |

Pour en savoir plus, consultez la [présentation des fonctionnalités (en chinois)](docs/功能介绍.md).

## Aperçu de l’interface

Dépliez une rubrique pour voir les captures d’écran. Les écrans présentent des données de démonstration. Dans les captures d’écran, les noms des personnes et des classes proviennent des données de démonstration en chinois.

<details>
<summary>Scolarité : trouver une salle libre et planifier un cours</summary>

Consultez l’occupation de chaque salle pour la journée. Cliquez sur un créneau libre pour y placer un cours.

![Créneaux libres et occupés pour une journée, avec la capacité de chaque salle à gauche](docs/screenshots/en/start-rooms.png)

</details>

<details>
<summary>Enseignants et élèves : utiliser XueHang sur téléphone</summary>

Les enseignants peuvent consulter leur planning, faire l’appel et corriger les devoirs. Les élèves peuvent vérifier la salle, signaler leur présence et rendre leurs devoirs.

<img src="docs/screenshots/en/start-teacher.png" alt="Accueil de l’enseignant sur téléphone : cours en cours, nombre d’élèves dont la présence a été enregistrée au cours précédent et devoirs à corriger" width="300"> <img src="docs/screenshots/en/start-student.png" alt="Accueil de l’élève : cours du jour, devoirs à rendre prochainement et tâches en attente" width="300">

</details>

<details>
<summary>Scolarité à l’université : consulter les inscriptions aux cours et les listes d’attente</summary>

Pour chaque cours, vous voyez le nombre d’inscrits, le nombre de places et le nombre de personnes sur liste d’attente.

![Cours de présentation du projet de recherche : 2 inscrits pour 2 places et 1 personne sur liste d’attente](docs/screenshots/en/start-registration.png)

</details>

<details>
<summary>Secrétariat d’une école de japonais : suivre les pièces des dossiers d’admission</summary>

Pour chaque candidat, la liste indique l’état des pièces, la prochaine étape et la date limite.

![Liste des candidats avec état des pièces, prochaine étape, prochaine échéance et personne chargée du dossier](docs/screenshots/en/start-intake.png)

</details>

<details>
<summary>Secrétariat d’une école de japonais : valider les taux de présence du mois</summary>

Le haut de la page indique le nombre de séances où l’appel est incomplet. Les élèves dont le taux de présence est le plus bas figurent en tête de liste.

![Confirmation mensuelle : 122 étudiants, 4 séances où l’appel est incomplet et les taux de présence les plus bas en premier (interface en anglais)](docs/screenshots/en/attendance-month.png)

</details>

<details>
<summary>Comptabilité : enregistrer un paiement et émettre un reçu</summary>

Retrouvez la demande de paiement (請求書) de l’élève. Vérifiez le versement sur le relevé bancaire, puis enregistrez-le. Vous pouvez ensuite émettre le reçu (領収書).

![Le registre contient une demande de paiement de 9 000 CNY pour la deuxième échéance et des pièces en yens](docs/screenshots/en/start-ledger.png)

</details>

Le [guide de prise en main (en anglais)](docs/快速上手.en.md) présente les écrans et les étapes à suivre pour les autres métiers.

## Essayer XueHang

Pour un simple aperçu, utilisez la [démo en ligne](https://xuehangcrm-test.amiya.fun/). Pour installer XueHang sur votre ordinateur ou votre serveur, suivez les étapes ci-dessous.

Confiez cette étape à un collègue qui sait utiliser la ligne de commande. Installez Git, Docker et Docker Compose, puis démarrez Docker. Exécutez ces commandes dans un terminal Bash (Git Bash sous Windows) :

```bash
git clone https://github.com/MRTangwin8/XueHang.git
cd XueHang
./deploy.sh
```

1. Sur le même ordinateur, ouvrez `http://localhost:8080`. Saisissez le code d’installation affiché dans le terminal.
2. Choisissez SQLite comme base de données. Cliquez sur « Tester la connexion », puis sur « Suivant ».
3. Renseignez le campus et choisissez un modèle d’établissement. Si vous importez les données de démonstration, les 4 campus prédéfinis remplaceront le campus saisi.
4. Créez un compte administrateur. Cochez « Importer les données de démonstration », puis cliquez sur « Lancer l’installation ».
5. Connectez-vous avec le compte administrateur que vous venez de créer.

Si l’assistant signale que la base contient déjà des tables, choisissez une autre base vide. Ne videz pas les tables. Vous perdriez définitivement les données existantes.

**Essayez un autre rôle.** Les comptes de démonstration ci-dessous ont des mots de passe aléatoires. Utilisez le compte administrateur pour les réinitialiser avant de vous connecter.

| Où se connecter | Comptes | Où réinitialiser le mot de passe |
|---|---|---|
| Page d’accueil | Scolarité `jw01`, conseiller `sales01`, enseignant `t01`, secrétariat `sw01` | Dans « Paramètres système → Comptes et rôles → Comptes du personnel », cliquez sur « Plus → Réinitialiser le mot de passe » |
| Portail des élèves `/portal` | `S2026001` à `S2026020` | Dans la fiche de l’élève, cliquez sur « Plus → Réinitialiser le mot de passe du portail » |

Par défaut, XueHang n’est accessible que sur l’ordinateur où il est installé. Pour y accéder depuis un téléphone ou un autre ordinateur, suivez le [guide de déploiement (en chinois)](docs/部署指南.md). Avant d’utiliser les données de votre établissement, réinstallez XueHang avec une base vide. Laissez la case des données de démonstration décochée. Suivez ensuite la [liste de contrôle du premier jour (en anglais)](docs/快速上手.en.md#first-day-checklist).

## Données et droits d’accès

- **Où sont stockées les données ?** Les données de l’établissement sont dans sa propre base de données. Les fichiers déposés sont sur son serveur.
- **Qui peut voir quoi ?** Les droits dépendent du poste. Chaque personne peut avoir accès uniquement à ses propres données, à celles de son campus ou à toutes les données.
- **Qui a modifié quoi ?** L’administrateur peut consulter le journal des opérations.
- **Comment faire une sauvegarde ?** Si vous utilisez Docker, exécutez `./deploy.sh backup` en dehors des heures de cours. Le service s’arrête brièvement pendant la sauvegarde. Si vous utilisez une base externe MySQL, MariaDB ou PostgreSQL, sauvegardez-la séparément.

Avant d’envoyer des e-mails, renseignez le serveur de messagerie (SMTP) de l’établissement dans « Paramètres système ».

## Documentation et aide

- Prise en main : [Guide de démarrage (en anglais)](docs/快速上手.en.md) · [Guide d’utilisation (en chinois)](docs/使用指南.md) · [Présentation des fonctionnalités (en chinois)](docs/功能介绍.md)
- Installation et maintenance : [Déploiement (en chinois)](docs/部署指南.md) · [Mise à niveau (en chinois)](docs/升级说明.md) · [Sécurité (en chinois)](docs/安全说明.md)
- Problème ou suggestion : [ouvrez un ticket](https://github.com/MRTangwin8/XueHang/issues). Indiquez la version, votre rôle, les étapes suivies et le résultat obtenu.
- Aide au déploiement : écrivez à [mrtangwin8@gmail.com](mailto:mrtangwin8@gmail.com).

## Technologies et exécution en local

| Composant | Technologies |
|---|---|
| Environnement | Node.js 24 (recommandé) ou une version de la série 22 à partir de 22.12 ; npm workspaces, TypeScript |
| Serveur `server/` | Fastify 5, Prisma 7, Zod 4 |
| Interface `web/` | Vue 3, Vite 8, Element Plus, Pinia, vue-i18n 11 |
| Base de données | SQLite (par défaut), MySQL / MariaDB, PostgreSQL |

À la racine du dépôt, exécutez `npm install`. Ouvrez deux terminaux. Exécutez `npm run dev:server` dans l’un et `npm run dev:web` dans l’autre. Ouvrez `http://localhost:5173` et suivez les instructions de l’assistant d’installation.

Avant de proposer du code, consultez les [conventions de développement (en chinois)](docs/开发约定.md) et les [conventions i18n (en chinois)](docs/i18n约定.md).

## Licence

XueHang est un logiciel libre distribué sous [Apache License 2.0](LICENSE). Les mentions de droits d’auteur figurent dans [NOTICE](NOTICE). Pour les composants tiers, consultez les [licences tierces (en chinois)](docs/第三方许可.md).
