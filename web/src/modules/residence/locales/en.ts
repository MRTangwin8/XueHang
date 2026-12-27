export default {
  "res": {
    verifyRecord: "Check attendance and log guidance",
    saveCase: "Save and mark as handled",
    statMonth: "Reporting month",
    ratePeriod: "Attendance period",
    expiredDays: "Days since expiry: {n}",
    searchFirst: "Filters changed. Search before exporting.",
    filingTitle: "Student status changes: notify within 14 days",
    pendingFiling: "To file",
    filed: "Filed",
    fileAction: "Record filing",
    confirmFiling: "Confirm filing",
    filingHint: "With residence management enabled, a filing is created only when withdrawal, dismissal, graduation or program completion takes effect for a student with residence information. It is due 14 days after the effective date.",
    noFiling: "No student status changes awaiting notification.",
    "triggerRate": "Attendance at alert",
    "currentRate": "Current attendance",
    "verify": "Verify attendance",
    "disabled": "The school has disabled guardian reports.",
    "network": "Could not load the report. Check your connection and try again.",
    "retry": "Retry",
    "title": "Residence details",
    "list": "Residence overview",
    "cases": "Residence guidance",
    "nationality": "Nationality",
    "status": "Residence status",
    "expiresAt": "Residence expiry",
    "workPermit": "Part-time work permit",
    "workPermitAt": "Permit date",
    "passportExpiresAt": "Passport expiry",
    "cardLast4": "Residence card: last 4 characters",
    "current": "This month",
    "previous": "Previous month",
    "recent": "Last 3 months",
    "cumulative": "Attendance since enrollment",
    "expected": "Required units",
    "attended": "Units attended",
    "leave": "Leave units",
    "class": "Class",
    "days": "Expires within days",
    "day": "days",
    "below": "Attendance below (%)",
    "history": "Change history",
    "OPEN": "Open",
    "CLOSED": "Closed",
    "record": "Guidance record",
    "interview": "Interview ID (optional)",
    "guardian": "Guardian briefing",
    "monthly": "Monthly briefing",
    "low": "Low attendance alert",
    "expiry": "Residence expiry reminder",
    "monthlyRate": "Monthly attendance",
    "send": "Send viewing link",
    "revoke": "Revoke link",
    "privacy": "Guardian sharing settings",
    "privacyHint": "Choose what guardians can see. Hiding attendance or grades also hides all reports.",
    "minor": "The school requires sharing for students under 18.",
    "invalid": "Link unavailable. Contact the school.",
    "absent": "Absent",
    "residenceHint": "Enable campus expiry reminders and attendance by teaching unit. Turning off stops alerts and retains data.",
    "guardianHint": "Email temporary read-only links via SMTP. Set the site URL. Students without a birth date can opt out."
  },
  "system": {
    "rules": {
      "groups": {
        "residence": "Residence details",
        "guardian": "Guardian briefing"
      },
      "fields": {
        "residenceEnabled": "Enable residence management",
        "residencePortal": "Show residence details to students",
        "residenceRemindDays": "Days before expiry (press Enter)",
        "residenceUnitMinutes": "Minutes per unit",
        "residenceLeaveCounts": "Count leave as present",
        "residenceLateRule": "Late arrivals or early exits per unit lost each month (0: off)",
        "residenceIncludeVip": "Include VIP lessons",
        "residenceThreshold": "Attendance threshold (%)",
        "residenceLowMonths": "Consecutive low months",
        "guardianEnabled": "Enable guardian briefings",
        "guardianMinorCanOptOut": "Allow students under 18 to opt out",
        "guardianLinkDays": "Link validity (days)"
      }
    },
    "dicts": {
      "residenceStatuses": "Residence status"
    },
    "permGroups": {
      "residence": "Residence details"
    },
    "perms": {
      "residence": {
        "view": "View residence details",
        "manage": "Edit, export and provide guidance"
      }
    }
  },
  "home": {
    "todos": {
      "residence": "Residence guidance"
    }
  }
}
