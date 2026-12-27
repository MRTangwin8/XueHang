export default {
  "res": {
    verifyRecord: "Verificar asistencia y registrar orientación",
    saveCase: "Guardar y marcar como atendido",
    statMonth: "Mes de referencia",
    ratePeriod: "Período de asistencia",
    expiredDays: "Días desde el vencimiento: {n}",
    searchFirst: "Los filtros cambiaron. Busca antes de exportar.",
    filingTitle: "Cambios de situación académica: notificar en 14 días",
    pendingFiling: "Por notificar",
    filed: "Notificado",
    fileAction: "Registrar notificación",
    confirmFiling: "Confirmar registro",
    filingHint: "Con la gestión de residencia activada, solo se crea una notificación cuando se hace efectiva la baja, expulsión, graduación o finalización del programa de un estudiante con datos de residencia. El plazo vence 14 días después de esa fecha.",
    noFiling: "No hay cambios pendientes de notificación.",
    "triggerRate": "Asistencia al avisar",
    "currentRate": "Asistencia actual",
    "verify": "Verificar asistencia",
    "disabled": "El centro ha desactivado los informes para tutores.",
    "network": "No se pudo cargar el informe. Comprueba tu conexión y vuelve a intentarlo.",
    "retry": "Reintentar",
    "title": "Estatus de residencia",
    "list": "Estatus y vencimientos de residencia",
    "cases": "Orientación sobre el estatus de residencia",
    "nationality": "Nacionalidad",
    "status": "Estatus de residencia",
    "expiresAt": "Vencimiento del permiso de residencia",
    "workPermit": "Permiso de actividad adicional",
    "workPermitAt": "Fecha de autorización",
    "passportExpiresAt": "Vencimiento del pasaporte",
    "cardLast4": "Tarjeta: últimos 4 caracteres",
    "current": "Este mes",
    "previous": "Mes anterior",
    "recent": "Últimos 3 meses",
    "cumulative": "Asistencia desde la inscripción",
    "expected": "Unidades previstas",
    "attended": "Unidades asistidas",
    "leave": "Ausencia justificada",
    "class": "Clase",
    "days": "Vence en días",
    "day": "días",
    "below": "Asistencia inferior (%)",
    "history": "Historial",
    "OPEN": "Pendiente",
    "CLOSED": "Resuelto",
    "record": "Registro de orientación",
    "interview": "ID de entrevista (opcional)",
    "guardian": "Boletín para tutores",
    "monthly": "Boletín mensual",
    "low": "Alerta de baja asistencia",
    "expiry": "Aviso de vencimiento del permiso de residencia",
    "monthlyRate": "Asistencia mensual",
    "send": "Enviar enlace",
    "revoke": "Revocar enlace",
    "privacy": "Privacidad ante tutores",
    "privacyHint": "Elija qué compartir. Ocultar asistencia o notas oculta todos los informes.",
    "minor": "El centro exige compartir los datos antes de los 18 años.",
    "invalid": "Enlace no disponible. Contacte con el centro.",
    "absent": "Ausente",
    "residenceHint": "Activa avisos y asistencia por unidad. Al desactivar se conservan los datos.",
    "guardianHint": "Enlaces temporales de lectura por correo. Configure SMTP y URL. Sin fecha de nacimiento se permite desactivar el acceso."
  },
  "system": {
    "rules": {
      "groups": {
        "residence": "Estatus de residencia",
        "guardian": "Boletín para tutores"
      },
      "fields": {
        "residenceEnabled": "Activar la gestión del estatus de residencia",
        "residencePortal": "Mostrar el estatus de residencia al estudiante",
        "residenceRemindDays": "Días de aviso (Intro)",
        "residenceUnitMinutes": "Minutos por unidad",
        "residenceLeaveCounts": "Contar permisos como asistencia",
        "residenceLateRule": "Retrasos o salidas por unidad descontada al mes (0: no)",
        "residenceIncludeVip": "Incluir clases VIP",
        "residenceThreshold": "Umbral de asistencia (%)",
        "residenceLowMonths": "Meses seguidos bajo el umbral",
        "guardianEnabled": "Activar boletín",
        "guardianMinorCanOptOut": "Permitir desactivar antes de los 18 años",
        "guardianLinkDays": "Validez del enlace (días)"
      }
    },
    "dicts": {
      "residenceStatuses": "Estatus de residencia"
    },
    "permGroups": {
      "residence": "Estatus de residencia"
    },
    "perms": {
      "residence": {
        "view": "Ver estatus de residencia",
        "manage": "Editar, exportar y orientar"
      }
    }
  },
  "home": {
    "todos": {
      "residence": "Orientación sobre el estatus de residencia"
    }
  }
}
