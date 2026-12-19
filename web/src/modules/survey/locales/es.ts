export default {
  survey: {
    menu: {
      manage: "Encuestas y evaluaciones docentes",
      mine: "Mis evaluaciones docentes",
      portal: "Mis encuestas"
    },
    kind: {
      GENERAL: "Encuesta interna",
      EVAL: "Evaluación docente",
      PUBLIC: "Encuesta pública"
    },
    kindLabel: "Tipo de encuesta",
    status: {
      DRAFT: "Borrador",
      WAITING: "Programada",
      OPEN: "Abierta",
      CLOSED: "Cerrada",
      DONE: "Enviada"
    },
    types: {
      SINGLE: "Opción única",
      MULTI: "Selección múltiple",
      RATING: "Valoración",
      TEXT: "Respuesta libre"
    },
    title: "Título de la encuesta",
    create: "Nueva encuesta",
    anonymous: "Anónima",
    description: "Descripción",
    thanksText: "Mensaje de agradecimiento",
    share: "Compartir el resumen con el docente al cerrar",
    minShow: "Mínimo de respuestas por clase (al menos 3)",
    toLead: "Registrar contactos en el CRM con consentimiento",
    help: "Ayuda (opcional)",
    up: "Subir",
    down: "Bajar",
    saveDraft: "Guardar borrador",
    sync: "Añadir nuevos estudiantes",
    remind: "Enviar recordatorio",
    close: "Cerrar encuesta",
    confirm: {
      publish: "Al publicar se bloquearán las preguntas y los ajustes y se avisará a los alumnos asignados. ¿Publicar?",
      close: "No se admitirán más respuestas. ¿Cerrar?",
      sync: "¿Añadir nuevos alumnos sin borrar la lista ni las respuestas anteriores?",
      remind: "¿Avisar solo a quienes no hayan respondido? Una vez cada 24 horas."
    },
    notified: "Alumnos avisados: {n}",
    report: "Resultados",
    responses: "Respuestas: {n}",
    hidden: "No hay suficientes respuestas para mostrar el resultado.",
    roster: "Respuestas identificadas",
    pending: "Pendiente",
    mineHint: "Solo aparecen evaluaciones cerradas y compartidas con suficientes respuestas por clase.",
    portal: {
      homeTitle: "Encuestas pendientes",
      empty: "No hay encuestas pendientes",
      fill: "Responder",
      confirm: "No podrá editar las respuestas después de enviarlas. ¿Enviar?",
      thanks: "¡Gracias por sus comentarios!",
      privacy: "Su nombre no se vincula a sus respuestas. Evite datos que lo identifiquen en el texto.",
      contact: "Deje sus datos para recibir orientación o salte esta sección.",
      consent: "Acepto que el centro guarde mis datos y me contacte sobre sus cursos.",
      unavailable: "Encuesta no disponible. Revise el enlace y las fechas."
    }
  }
}
