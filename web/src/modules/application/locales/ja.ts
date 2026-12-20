export default {
  "application": {
    "menu": {
      "manage": "各種申請",
      "types": "申請種別の設定",
      "portal": "各種申請"
    },
    "presets": { CERTIFICATE: "証明書交付申請",
      "ENROLLMENT_CERT": "在学証明書",
      "GRADE_CERT": "成績証明書",
      "LEAVE": "休学申請",
      "RESUME": "復学申請",
      "WITHDRAW": "退学申請",
      "ABSENCE": "公欠届",
      "RETAKE": "追試申請",
      "ADDRESS": "住所変更"
    },
    "labels": { kind: "種類", lang: "言語",
      "purpose": "用途",
      "copies": "部数",
      "start": "開始日",
      "end": "終了日",
      "reason": "理由",
      "date": "日付",
      "subject": "科目",
      "address": "新住所"
    },
    "status": {
      "SUBMITTED": "審査中",
      "RETURNED": "要修正",
      "APPROVED": "承認済み・手続き待ち",
      "REJECTED": "却下",
      "DONE": "手続き完了",
      "CANCELLED": "取下げ済み"
    },
    "actions": {
      "SUBMIT": "申請する",
      "RESUBMIT": "再申請",
      "APPROVE": "承認",
      "REJECT": "却下",
      "RETURN": "差し戻し",
      "DONE": "手続きを完了",
      "CANCEL": "申請を取り下げる"
    },
    "flow": {
      "ONE": "教務の承認",
      "TWO": "担当教員 → 教務"
    },
    "step": {
      "teacher": "担当教員の審査",
      "office": "教務の審査"
    },
    "type": "申請種別",
    "typeName": "種別名",
    "preset": "初期設定",
    "process": "承認フロー",
    "fields": "申請項目",
    "needFile": "添付必須",
    "attachments": "添付書類",
    "resultFiles": "結果ファイル",
    "setupHint": "初期設定の申請種別は無効です。有効にすると対象校舎の学生が申請できます。設定の変更は新規申請にのみ反映されます。",
    "teacherHint": "担当教員がいない場合は、教務が直接審査します。",
    "manualHint": "学籍は自動更新されません。手続き完了後、必要に応じて学生情報を手動で更新してください。",
    "fileHint": "PDF、JPG、PNG、WebP、Word、Excel 形式で最大 5 件。",
    "fileNeeded": "申請書類を添付してください",
    "limit": "ファイルは最大 5 件までです",
    "mustAgree": "チェックを入れてください",
    "available": "申請できる手続き",
    "mine": "自分の申請",
    "pending": "自分の承認待ち",
    "processing": "手続き待ち",
    "noTypes": "現在申請できる手続きはありません",
    "empty": "申請履歴はありません",
    "apply": "申請内容を入力",
    "submittedAt": "申請日時",
    "version": "第 {n} 版",
    "history": "処理履歴",
    "previous": "修正前の内容を表示",
    "result": "処理結果",
    "note": "審査コメント",
    "reason": "理由を入力してください",
    "search": "氏名または学籍番号",
    "confirm": "「{action}」を実行しますか？"
  }
}
