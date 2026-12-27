export const groups = [
  { name: 'intake', fields: ['intakeEnabled','intakeLinkDays','intakeUploadMB','intakeDailyUploads','intakeCoeMonths','intakeDocRemindDays','intakeTuitionRemindDays','intakeCoeExpireRemindDays','intakeArrivalRemindDays','intakeRetentionMonths'] },
  { name: 'residence', fields: ['residenceEnabled','residencePortal','residenceRemindDays','residenceUnitMinutes','residenceLeaveCounts','residenceLateRule','residenceIncludeVip','residenceThreshold','residenceLowMonths','workHoursEnabled','workHoursWeekly','workHoursDaily','workHoursReport','lessonHoursYear','lessonHoursWeeks','lessonHoursWeekly','lessonBreakMinutes'] },
  { name: 'billing', fields: ['billingEnabled','billingPortal','billingRemindBefore','billingRemindLate'] },
  { name: 'guardian', fields: ['guardianEnabled','guardianMinorCanOptOut','guardianLinkDays'] },
  { name: 'vip', fields: ['vipAutoConfirmEnabled', 'vipAutoConfirmHours', 'vipStudentConfirm', 'vipRecordRequired'] },
  { name: 'interview', fields: ['interviewCancelLockHours', 'interviewConfirmText'] },
  { name: 'document', fields: ['documentEditHours', 'documentMaxEdits', 'documentReturnDays', 'documentRulesText'] },
  { name: 'print', fields: ['printFileTypes', 'printCurrency', 'printPriceBW', 'printPriceColor', 'printCutoff', 'printReadyTime', 'printGuideText'] },
  { name: 'money', fields: ['timezone', 'wageCurrency'] },
  { name: 'student', fields: ['maxAdmissions'] },
  { name: 'board', fields: ['sessionRoomRequired', 'classAutoExtendWeeks', 'scheduleNotice', 'lessonRemindHours', 'calendarFeedEnabled', 'teacherCheckIn', 'boardStartHour', 'boardEndHour'] },
  { name: 'learning', fields: ['studentCheckIn', 'studentCheckInLateMinutes', 'studentCheckInIps', 'makeupStatuses', 'makeupDays', 'alertEnabled', 'alertAbsenceStreak', 'alertOverdueCount', 'alertLowRate', 'alertLowRateMin', 'alertWindowDays'] },
  { name: 'academic', fields: ['academicEnabled', 'academicCreditCap','graduatePortal','examEligibilityRate','examLateRule','diplomaLabel','diplomaNoFormat','certificateNoFormat'] },
  { name: 'customer', fields: ['customerRecycleEnabled', 'customerRecycleDays'] },
  { name: 'numbering', fields: ['studentNoPrefix', 'orderNoPrefix', 'uploadMaxMB'] },
  { name: 'cleanup', fields: ['logKeepMonths', 'noticeKeepMonths'] },
  { name: 'login', fields: ['loginLockEnabled', 'loginMaxFailures', 'loginIpMaxFailures', 'loginLockMinutes', 'sessionDays'] },
  { name: 'portal', fields: ['portalModules', 'portalHomeSections', 'portalWelcomeTitle', 'portalWelcomeText', 'portalHomeShowFiles', 'portalQuizPractice', 'portalGradeShowRank', 'portalGradeShowAverage', 'portalGradeShowBest'] },
  { name: 'timetable', fields: ['timetableExportTitle', 'timetableExportFooter', 'timetableExportShowTeacher', 'timetableExportShowRoom'] },
  { name: 'demo', fields: ['readOnlyCanSchedule'] },
] as const

export const fieldLabel = (key: string) => key.startsWith('makeup') ? 'makeup.rules.' + key : 'system.rules.fields.' + key
