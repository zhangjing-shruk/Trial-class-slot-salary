export const QA_CHECKS = [
 ['flow','课堂流程顺畅','Lesson flow was good'],
 ['prepared','老师准备充分、授课自信','Teacher was prepared and confident'],
 ['quality','授课质量良好（材料与节奏）','Class quality was good (materials and pace)'],
 ['interaction','学生互动良好','Students interacted well'],
];

export const QA_RATINGS = [
 ['excellent','优秀','Excellent'],
 ['average','一般','Average'],
 ['poor','待改进','Needs improvement'],
];

function isCalendarDate(value) {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
 const parsed = new Date(value + 'T00:00:00Z');
 return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === value;
}

export function qaRoster(data, month) {
 const reviewed = new Set(Object.values(data.teacherQA || {}).filter(record => record.kind !== 'followup' && record.month === month).map(record => record.teacherId));
 return data.teachers.filter(teacher =>
  reviewed.has(teacher.id) ||
  (!teacher.deletedAt && (!teacher.qaJoinedOn || teacher.qaJoinedOn.slice(0,7) <= month))
 );
}

export function qaSlots(data, teacher, month, kind) {
 const lessons = kind === 'onboarding' ? [1,2,3] : [1];
 return lessons.map(lesson => {
  const key = kind === 'onboarding' ? `${teacher.id}:onboarding:${lesson}` : `${teacher.id}:monthly:${month}`;
  return {key,lesson,kind,record:data.teacherQA?.[key]};
 });
}

export function qaWatchlist(data) {
 const records = Object.values(data.teacherQA || {}).sort((a,b) =>
  (a.qaDate || a.date).localeCompare(b.qaDate || b.date) ||
  (a.createdAt || a.updatedAt || '').localeCompare(b.createdAt || b.updatedAt || ''));
 const progress = new Map();
 for (const record of records) {
  if (record.rating === 'poor' && (record.kind !== 'followup' || progress.has(record.teacherId))) {
   progress.set(record.teacherId,{trigger:record,passed:0});
  } else if (['excellent','average'].includes(record.rating) && progress.has(record.teacherId)) {
   const state = progress.get(record.teacherId);
   state.passed++;
   if (state.passed >= 2) progress.delete(record.teacherId);
  }
 }
 return data.teachers.filter(teacher => !teacher.deletedAt && progress.has(teacher.id))
  .map(teacher => ({teacher,...progress.get(teacher.id)}));
}

export function followUpSlot(data, teacherId, id) {
 const key = `${teacherId}:followup:${id}`;
 return {key,id,kind:'followup',record:data.teacherQA?.[key]};
}

export function saveTeacherQA(data, teacherId, month, kind, lesson, draft, followUpId) {
 const teacher = data.teachers.find(item => item.id === teacherId);
 const en = draft.language === 'en';
 const fail = (zh, english) => { throw Error(en ? english : zh); };
 if (!teacher || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !['monthly','onboarding','followup'].includes(kind))
  fail('无效的质检任务。','Invalid QA task.');
 const slot = kind === 'followup'
  ? (followUpId && followUpSlot(data,teacherId,followUpId))
  : qaSlots(data, teacher, month, kind).find(item => item.lesson === lesson);
 if (!slot || (teacher.deletedAt && !slot.record) ||
     (kind === 'onboarding' && teacher.qaJoinedOn?.slice(0,7) !== month))
  fail('该老师没有此质检任务。','This QA task is not assigned to the teacher.');
 const date = draft.date;
 if (!isCalendarDate(date) || (teacher.qaJoinedOn && date < teacher.qaJoinedOn) ||
     (kind === 'monthly' && date.slice(0,7) !== month))
  fail('请核对上课日期。常规检查须属于所选月份，新老师的上课日期须在建档日或之后。','Check the class date. Monthly QA must use the selected month. The class cannot predate the teacher profile.');
 if (!isCalendarDate(draft.qaDate))
  fail('请选择有效的 QA 日期。','Select a valid QA date.');
 if (kind === 'followup' && !slot.record) {
  const state = qaWatchlist(data).find(item => item.teacher.id === teacherId);
  if (!state || draft.qaDate < (state.trigger.qaDate || state.trigger.date))
   fail('跟进 QA 日期须在最近一次「待改进」的 QA 日期当天或之后。','Use a follow-up QA date on or after the latest Needs Improvement QA.');
 }
 const replayUrl = draft.replayUrl.trim();
 const legacyClassName = slot.record?.className;
 if (!replayUrl && !legacyClassName)
  fail('请填写课程回放链接。','Enter the class replay link.');
 if (replayUrl) {
  let url;
  try { url = new URL(replayUrl); } catch {}
  if (!url || !['http:','https:'].includes(url.protocol) || url.username || url.password)
   fail('请填写有效的 HTTP 或 HTTPS 回放链接。','Enter a valid HTTP or HTTPS replay link.');
 }
 if (!QA_RATINGS.some(([value]) => value === draft.rating))
  fail('请选择课堂评价。','Select an evaluation.');
 const record = {
  teacherId, month:kind === 'followup' ? draft.qaDate.slice(0,7) : month, kind, date, qaDate:draft.qaDate, replayUrl,
  ...(kind === 'followup' ? {followUpId} : {lesson}),
  ...(legacyClassName ? {className:legacyClassName} : {}),
  student: draft.student.trim(), rating: draft.rating, notes: draft.notes.trim(),
  checks: QA_CHECKS.map(([key]) => key).filter(key => draft.checks.includes(key)),
  updatedAt: new Date().toISOString(),
  createdAt: slot.record?.createdAt || slot.record?.updatedAt || new Date().toISOString(),
 };
 // Replace the snapshot once so shared sync sees a complete record.
 data.teacherQA = {...data.teacherQA,[slot.key]:record};
 return record;
}
