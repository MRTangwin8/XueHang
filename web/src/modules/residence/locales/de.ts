export default {
  "res": {
    "title": "Aufenthaltsdaten",
    "list": "Aufenthaltsübersicht",
    "cases": "Aufenthaltsberatung",
    "nationality": "Staatsangehörigkeit",
    "status": "Aufenthaltsstatus",
    "expiresAt": "Aufenthalt bis",
    "workPermit": "Erlaubnis für Nebentätigkeiten",
    "workPermitAt": "Genehmigungsdatum",
    "passportExpiresAt": "Pass gültig bis",
    "cardLast4": "Aufenthaltskarte: letzte 4 Zeichen",
    "current": "Dieser Monat",
    "previous": "Vormonat",
    "recent": "Letzte 3 Monate",
    "cumulative": "Anwesenheit seit Eintritt",
    "expected": "Sollstunden",
    "attended": "Anwesend (Std.)",
    "leave": "Entschuldigte Stunden",
    "class": "Klasse",
    "days": "Frist in Tagen",
    "day": "Tage",
    "below": "Anwesenheit unter (%)",
    "history": "Änderungsverlauf",
    "OPEN": "Offen",
    "CLOSED": "Erledigt",
    "record": "Beratungsprotokoll",
    "interview": "Gesprächsnummer (optional)",
    "guardian": "Elternbericht",
    "monthly": "Monatsbericht",
    "low": "Warnung bei geringer Anwesenheit",
    "expiry": "Erinnerung an die Aufenthaltsfrist",
    "monthlyRate": "Monatliche Anwesenheit",
    "send": "Link senden",
    "revoke": "Link widerrufen",
    "privacy": "Freigaben für Eltern",
    "privacyHint": "Wählen Sie die Freigaben. Ohne Anwesenheit oder Noten werden alle Berichte ausgeblendet.",
    "minor": "Unter 18 Jahren ist die Freigabe vorgeschrieben.",
    "invalid": "Link nicht verfügbar. Bitte die Schule kontaktieren.",
    "absent": "Nicht angetreten",
    "residenceHint": "Aktiviert Fristen und Anwesenheit nach Unterrichtseinheiten. Daten bleiben beim Abschalten erhalten.",
    "guardianHint": "Befristete Leselinks per E-Mail. SMTP und Website-URL einrichten. Ohne Geburtsdatum ist ein Widerspruch möglich."
  },
  "system": {
    "rules": {
      "groups": {
        "residence": "Aufenthaltsdaten",
        "guardian": "Elternbericht"
      },
      "fields": {
        "residenceEnabled": "Aufenthaltsverwaltung aktivieren",
        "residencePortal": "Aufenthaltsdaten für Lernende anzeigen",
        "residenceRemindDays": "Vorlauf in Tagen (Enter)",
        "residenceUnitMinutes": "Minuten je Einheit",
        "residenceLeaveCounts": "Entschuldigt als anwesend zählen",
        "residenceLateRule": "Verspätungen oder frühe Abgänge je Fehlstunde im Monat (0: aus)",
        "residenceIncludeVip": "VIP-Unterricht einbeziehen",
        "residenceThreshold": "Anwesenheitsschwelle (%)",
        "residenceLowMonths": "Monate in Folge unter dem Grenzwert",
        "guardianEnabled": "Elternberichte aktivieren",
        "guardianMinorCanOptOut": "Widerspruch unter 18 erlauben",
        "guardianLinkDays": "Linkgültigkeit (Tage)"
      }
    },
    "dicts": {
      "residenceStatuses": "Aufenthaltsstatus"
    },
    "permGroups": {
      "residence": "Aufenthaltsdaten"
    },
    "perms": {
      "residence": {
        "view": "Aufenthaltsdaten ansehen",
        "manage": "Bearbeiten, exportieren und beraten"
      }
    }
  },
  "home": {
    "todos": {
      "residence": "Aufenthaltsberatung"
    }
  }
}
