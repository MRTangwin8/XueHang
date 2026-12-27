export default {
  "res": {
    verifyRecord: "出席確認・指導記録",
    saveCase: "保存して対応済みにする",
    statMonth: "集計月",
    ratePeriod: "出席率の集計期間",
    expiredDays: "期限切れから {n} 日",
    searchFirst: "条件が変更されました。先に検索してください。",
    filingTitle: "学籍異動の届出（14日以内）",
    pendingFiling: "未届出",
    filed: "届出済み",
    fileAction: "届出日を登録",
    confirmFiling: "登録を確定",
    filingHint: "在留管理が有効で、在留情報が登録されている学生の退学・除籍・卒業・修了が発効した場合に限り、届出記録が自動作成されます。期限は発効日の14日後です。",
    noFiling: "届出が必要な学籍異動はありません。",
    "triggerRate": "アラート時の出席率",
    "currentRate": "現在の出席率",
    "verify": "出欠を確認",
    "disabled": "学校が保護者向けレポートの公開を停止しています。",
    "network": "レポートを読み込めません。通信環境を確認して再試行してください。",
    "retry": "再試行",
    "title": "在留情報",
    "list": "在留一覧",
    "cases": "在留指導",
    "nationality": "国籍",
    "status": "在留資格",
    "expiresAt": "在留期限",
    "workPermit": "資格外活動許可",
    "workPermitAt": "許可日",
    "passportExpiresAt": "旅券の有効期限",
    "cardLast4": "在留カード下4桁",
    "current": "当月",
    "previous": "前月",
    "recent": "直近3か月",
    "cumulative": "入学以来の出席率",
    "expected": "授業時数",
    "attended": "出席時数",
    "leave": "届出欠席時数",
    "class": "クラス",
    "days": "期限までの日数",
    "day": "日",
    "below": "出席率未満 (%)",
    "history": "変更履歴",
    "OPEN": "未対応",
    "CLOSED": "対応済み",
    "record": "指導記録",
    "interview": "面談記録番号（任意）",
    "guardian": "保護者向けレポート",
    "monthly": "月次レポート",
    "low": "出席率低下のお知らせ",
    "expiry": "在留期限のお知らせ",
    "monthlyRate": "月間出席率",
    "send": "閲覧リンクを送信",
    "revoke": "リンクを無効化",
    "privacy": "保護者への公開設定",
    "privacyHint": "保護者への公開項目を選択します。出欠または成績を非公開にすると、学習報告書もすべて非公開になります。",
    "minor": "18歳未満は学校の設定により非公開にできません。",
    "invalid": "リンクを利用できません。学校にお問い合わせください。",
    "absent": "欠試",
    "residenceHint": "期限通知と時数別の出席集計を有効にします。無効にしてもデータは保持されます。",
    "guardianHint": "SMTPとサイトURLを設定すると、閲覧専用の期限付きリンクを送信できます。生年月日未登録の場合は公開を停止できます。"
  },
  "system": {
    "rules": {
      "groups": {
        "residence": "在留情報",
        "guardian": "保護者向けレポート"
      },
      "fields": {
        "residenceEnabled": "在留管理を有効化",
        "residencePortal": "学生に在留情報を表示",
        "residenceRemindDays": "通知日数（入力後にEnter）",
        "residenceUnitMinutes": "1時限の分数",
        "residenceLeaveCounts": "届出欠席を出席扱いにする",
        "residenceLateRule": "月内の遅刻・早退何回で1時限欠席とするか（0は無効）",
        "residenceIncludeVip": "VIP授業を含む",
        "residenceThreshold": "出席率の基準 (%)",
        "residenceLowMonths": "基準未満の連続月数",
        "guardianEnabled": "保護者向けレポートを有効化",
        "guardianMinorCanOptOut": "18歳未満の公開停止を許可",
        "guardianLinkDays": "リンク有効日数"
      }
    },
    "dicts": {
      "residenceStatuses": "在留資格"
    },
    "permGroups": {
      "residence": "在留情報"
    },
    "perms": {
      "residence": {
        "view": "在留情報の閲覧",
        "manage": "編集・出力・在留指導"
      }
    }
  },
  "home": {
    "todos": {
      "residence": "在留指導"
    }
  }
}
