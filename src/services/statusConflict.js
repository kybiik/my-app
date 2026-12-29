const legacyConflict = 'Статус змінився в іншій вкладці.'

export function isStatusConflict(edit) {
  // КП 2.15 also stored the numeric HTTP code directly in issue.
  if (edit.issueStatus === undefined) {
    return edit.issue === legacyConflict || edit.issue === 409
  }
  return edit.issueStatus === 409
}
