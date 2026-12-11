/** Scheduled job types offered to schools when creating a job. */
export const JOB_TYPES: { value: string; label: string; defaultCron: string }[] = [
  { value: 'absence_digest', label: 'Daily absence digest', defaultCron: '0 8 * * *' },
  { value: 'fee_reminder', label: 'Fee due-date reminders', defaultCron: '0 9 * * *' },
  { value: 'weekly_bursar_summary', label: 'Weekly bursar summary', defaultCron: '0 9 * * 1' },
  { value: 'results_published', label: 'Results published notice', defaultCron: '0 17 * * *' },
]
