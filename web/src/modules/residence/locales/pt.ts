export default {
  "res": {
    verifyRecord: "Conferir frequência e registrar orientação",
    saveCase: "Salvar e marcar como atendido",
    statMonth: "Mês de referência",
    ratePeriod: "Período de frequência",
    expiredDays: "Dias desde o vencimento: {n}",
    searchFirst: "Filtros alterados. Pesquise antes de exportar.",
    filingTitle: "Mudanças de situação acadêmica: comunicar em até 14 dias",
    pendingFiling: "A comunicar",
    filed: "Comunicado",
    fileAction: "Registrar comunicação",
    confirmFiling: "Confirmar registro",
    filingHint: "Com a gestão de residência ativada, o registro só é criado quando entra em vigor a desistência, expulsão, formatura ou conclusão do curso de um aluno com dados de residência. O prazo vence 14 dias após essa data.",
    noFiling: "Não há mudanças de situação a comunicar.",
    "triggerRate": "Frequência no alerta",
    "currentRate": "Frequência atual",
    "verify": "Verificar frequência",
    "disabled": "A escola desativou os relatórios para responsáveis.",
    "network": "Não foi possível carregar o relatório. Verifique sua conexão e tente novamente.",
    "retry": "Tentar novamente",
    "title": "Status de residência",
    "list": "Status e prazos de residência",
    "cases": "Orientação sobre o status de residência",
    "nationality": "Nacionalidade",
    "status": "Status de residência",
    "expiresAt": "Vencimento da autorização de residência",
    "workPermit": "Permissão para atividade adicional",
    "workPermitAt": "Data de autorização",
    "passportExpiresAt": "Validade do passaporte",
    "cardLast4": "Últimos 4 caracteres do cartão",
    "current": "Este mês",
    "previous": "Mês anterior",
    "recent": "Últimos 3 meses",
    "cumulative": "Frequência desde a matrícula",
    "expected": "Unidades previstas",
    "attended": "Unidades frequentadas",
    "leave": "Ausências justificadas",
    "class": "Turma",
    "days": "Vence em dias",
    "day": "dias",
    "below": "Frequência abaixo (%)",
    "history": "Histórico",
    "OPEN": "Pendente",
    "CLOSED": "Concluído",
    "record": "Registro de orientação",
    "interview": "ID da entrevista (opcional)",
    "guardian": "Boletim para responsáveis",
    "monthly": "Boletim mensal",
    "low": "Alerta de baixa frequência",
    "expiry": "Aviso de vencimento da autorização de residência",
    "monthlyRate": "Frequência mensal",
    "send": "Enviar link",
    "revoke": "Revogar link",
    "privacy": "Compartilhamento com responsáveis",
    "privacyHint": "Escolha o que compartilhar. Ocultar frequência ou notas também oculta todos os relatórios.",
    "minor": "A escola exige compartilhamento para menores de 18 anos.",
    "invalid": "Link indisponível. Contate a escola.",
    "absent": "Ausente",
    "residenceHint": "Ativa avisos e frequência por unidade. Desativar preserva os dados.",
    "guardianHint": "Links temporários de leitura por e-mail. Configure SMTP e URL. Sem data de nascimento, é possível desativar o acesso."
  },
  "system": {
    "rules": {
      "groups": {
        "residence": "Status de residência",
        "guardian": "Boletim para responsáveis"
      },
      "fields": {
        "residenceEnabled": "Ativar gestão do status de residência",
        "residencePortal": "Mostrar o status de residência ao aluno",
        "residenceRemindDays": "Dias de antecedência (Enter)",
        "residenceUnitMinutes": "Minutos por unidade",
        "residenceLeaveCounts": "Contar licença como presença",
        "residenceLateRule": "Atrasos ou saídas por unidade perdida no mês (0: não)",
        "residenceIncludeVip": "Incluir aulas VIP",
        "residenceThreshold": "Limite de frequência (%)",
        "residenceLowMonths": "Meses seguidos abaixo do limite",
        "guardianEnabled": "Ativar boletim",
        "guardianMinorCanOptOut": "Permitir desativar antes dos 18 anos",
        "guardianLinkDays": "Validade do link (dias)"
      }
    },
    "dicts": {
      "residenceStatuses": "Status de residência"
    },
    "permGroups": {
      "residence": "Status de residência"
    },
    "perms": {
      "residence": {
        "view": "Ver status de residência",
        "manage": "Editar, exportar e orientar"
      }
    }
  },
  "home": {
    "todos": {
      "residence": "Orientação sobre o status de residência"
    }
  }
}
