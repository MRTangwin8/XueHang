export default {
  "res": {
    "title": "Séjour",
    "list": "Liste des séjours",
    "cases": "Suivi du séjour",
    "nationality": "Nationalité",
    "status": "Statut de séjour",
    "expiresAt": "Fin du séjour",
    "workPermit": "Autorisation d’activité annexe",
    "workPermitAt": "Date d’autorisation",
    "passportExpiresAt": "Expiration du passeport",
    "cardLast4": "Carte de séjour : 4 derniers caractères",
    "current": "Ce mois",
    "previous": "Mois précédent",
    "recent": "3 derniers mois",
    "cumulative": "Présence depuis l’inscription",
    "expected": "Unités prévues",
    "attended": "Unités suivies",
    "leave": "Absences justifiées",
    "class": "Classe",
    "days": "Échéance en jours",
    "day": "jours",
    "below": "Présence sous (%)",
    "history": "Historique",
    "OPEN": "À traiter",
    "CLOSED": "Traité",
    "record": "Compte rendu",
    "interview": "N° d’entretien (facultatif)",
    "guardian": "Bulletin aux responsables",
    "monthly": "Bulletin mensuel",
    "low": "Alerte d’assiduité",
    "expiry": "Rappel de fin de séjour",
    "monthlyRate": "Assiduité mensuelle",
    "send": "Envoyer le lien",
    "revoke": "Révoquer le lien",
    "privacy": "Partage avec les responsables",
    "privacyHint": "Choisissez les données partagées. Masquer les présences ou les notes masque tous les rapports.",
    "minor": "Le partage est obligatoire avant 18 ans.",
    "invalid": "Lien indisponible. Contactez l’école.",
    "absent": "Absent",
    "residenceHint": "Active les rappels et le suivi par unité. Les données restent après désactivation.",
    "guardianHint": "Liens temporaires en lecture seule par e-mail. Configurez SMTP et l’URL. Sans date de naissance, le refus est possible."
  },
  "system": {
    "rules": {
      "groups": {
        "residence": "Séjour",
        "guardian": "Bulletin aux responsables"
      },
      "fields": {
        "residenceEnabled": "Activer le suivi des séjours",
        "residencePortal": "Afficher le séjour aux étudiants",
        "residenceRemindDays": "Préavis en jours (Entrée)",
        "residenceUnitMinutes": "Minutes par unité",
        "residenceLeaveCounts": "Compter les absences justifiées comme présence",
        "residenceLateRule": "Retards ou départs anticipés par unité déduite par mois (0 : non)",
        "residenceIncludeVip": "Inclure les cours VIP",
        "residenceThreshold": "Seuil de présence (%)",
        "residenceLowMonths": "Mois consécutifs sous le seuil",
        "guardianEnabled": "Activer le bulletin",
        "guardianMinorCanOptOut": "Autoriser le refus avant 18 ans",
        "guardianLinkDays": "Validité du lien (jours)"
      }
    },
    "dicts": {
      "residenceStatuses": "Statut de séjour"
    },
    "permGroups": {
      "residence": "Séjour"
    },
    "perms": {
      "residence": {
        "view": "Consulter le séjour",
        "manage": "Modifier, exporter et accompagner"
      }
    }
  },
  "home": {
    "todos": {
      "residence": "Suivi du séjour"
    }
  }
}
