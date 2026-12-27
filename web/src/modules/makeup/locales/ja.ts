export default {
  makeup: {
    loadFailed: "読み込めませんでした。更新して再試行してください。",
    go: "補講に進む",
    backTodo: "未完了の補講に戻る",
    menu: {
      portal: "欠席時の補講",
      portalDetail: "補講の詳細"
    },
    panel: {
      title: "補講教材",
      note: "補講の案内",
      notePh: "欠席した学生に学習方法や要点を伝えます（2,000字以内）",
      links: "録画・資料リンク",
      linkTitlePh: "リンク名（例：授業の録画）",
      linkUrlPh: "https://...",
      addLink: "リンクを追加",
      linksHint: "http:// または https:// のリンクを5件まで登録できます。対象の欠席者にのみ表示されます。",
      needLinkTitle: "リンク名を入力してください",
      badLinkUrl: "URL は http:// または https:// で始めてください",
      noPack: "案内や録画リンクはまだありません",
      autoPreview: "自動でまとめた補講内容",
      previewUnits: "公開済み単元：{n}件",
      previewRecord: "学生向け授業記録",
      previewAssignments: "公開済み課題：{n}件",
      previewEmpty: "単元・授業記録・課題・補講案内がすべて空の場合、学生には表示されません。",
      studentsTitle: "補講対象者（{n}名）",
      noStudents: "補講対象者はいません",
      notified: "通知済み",
      viewed: "閲覧済み",
      done: "完了",
      pending: "未閲覧"
    },
    portal: {
      homeTitle: "未完了の補講",
      tabTodo: "未完了",
      tabAll: "すべての履歴",
      doneTag: "完了",
      todoTag: "未完了",
      emptyTodo: "未完了の補講はありません",
      emptyAll: "補講履歴はありません",
      back: "補講一覧に戻る",
      noteTitle: "教員からの補講案内",
      linksTitle: "録画・資料リンク",
      unitsTitle: "授業の単元",
      goCourse: "授業内容へ",
      recordTitle: "授業記録",
      lessonContent: "授業内容",
      lessonHomework: "課題の説明",
      assignmentsTitle: "今回の課題",
      dueAt: "締切",
      goHomework: "課題を確認",
      markDone: "補講を完了する",
      doneSuccess: "補講を完了しました",
      doneAt: "完了日時：{time}",
      doneHint: "補講の完了は学習進捗の記録にのみ使用され、元の出欠記録は変わりません。",
      notFound: "補講内容がないか、現在は閲覧対象外です"
    },
    rules: {
      makeupStatuses: "補講の対象となる出欠区分",
      makeupDays: "未完了の補講を表示する日数",
      makeupStatusesHint: "選択した出欠区分の学生が、その回の補講教材と録画を閲覧できます。出欠の変更は即時反映されます。1つ以上選択してください。",
      makeupDaysHint: "授業終了後の指定日数（1～90日）は未完了の補講をホームと「未完了」に表示します。その後も「すべての履歴」から確認できます。",
      makeupStatusesRequired: "対象となる出欠区分を1つ以上選択してください"
    }
  }
}
