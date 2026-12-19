export default {
  survey: {
    menu: {
      manage: "アンケート・授業評価",
      mine: "自分の授業評価",
      portal: "アンケート"
    },
    kind: {
      GENERAL: "通常アンケート",
      EVAL: "授業評価",
      PUBLIC: "公開アンケート"
    },
    kindLabel: "アンケートの種類",
    status: {
      DRAFT: "下書き",
      WAITING: "開始前",
      OPEN: "受付中",
      CLOSED: "終了",
      DONE: "回答済み"
    },
    types: {
      SINGLE: "単一選択",
      MULTI: "複数選択",
      RATING: "段階評価",
      TEXT: "自由記述"
    },
    title: "タイトル",
    create: "新規アンケート",
    anonymous: "匿名",
    description: "説明文",
    thanksText: "回答後のメッセージ",
    share: "終了後、担当講師に集計結果を公開",
    minShow: "クラス別の最低回答数（3件以上）",
    toLead: "同意を得た連絡先を見込み客として登録",
    help: "補足説明（任意）",
    up: "上へ",
    down: "下へ",
    saveDraft: "下書きを保存",
    sync: "対象者を追加",
    remind: "未回答者に通知",
    close: "受付終了",
    confirm: {
      publish: "公開後は設問と設定が固定され、対象の生徒に通知されます。公開しますか？",
      close: "以後の回答は受け付けません。終了しますか？",
      sync: "元の対象範囲から生徒を追加します。既存の名簿と回答は保持されます。続けますか？",
      remind: "未回答の生徒に通知しますか？24時間に1回までです。"
    },
    notified: "{n}名に通知しました",
    report: "結果を見る",
    responses: "回答 {n}件",
    hidden: "回答数が少ないため、この設問の結果は非表示です。",
    roster: "記名回答",
    pending: "未回答",
    mineHint: "終了済みで、共有が許可され、クラスの最低回答数に達した授業評価が表示されます。",
    portal: {
      homeTitle: "未回答のアンケート",
      empty: "未回答のアンケートはありません",
      fill: "回答する",
      confirm: "送信後は変更できません。送信しますか？",
      thanks: "ご回答ありがとうございました。",
      privacy: "回答に氏名は紐付きません。自由記述に個人が特定できる情報を記入しないでください。",
      contact: "受講相談をご希望の場合のみ連絡先をご記入ください。",
      consent: "入力した情報を学校が保存し、受講相談のために連絡することに同意します。",
      unavailable: "回答できません。リンクと受付期間をご確認ください。"
    }
  }
}
