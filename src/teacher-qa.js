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

export function qaRoster(data, month) {
 const reviewed = new Set(Object.values(data.teacherQA || {}).filter(record => record.month === month).map(record => record.teacherId));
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

export function saveTeacherQA(data, teacherId, month, kind, lesson, draft) {
 const teacher = data.teachers.find(item => item.id === teacherId);
 const en = draft.language === 'en';
 const fail = (zh, english) => { throw Error(en ? english : zh); };
 if (!teacher || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !['monthly','onboarding'].includes(kind))
  fail('无效的质检任务。','Invalid QA task.');
 const slot = qaSlots(data, teacher, month, kind).find(item => item.lesson === lesson);
 if (!slot || (teacher.deletedAt && !slot.record) ||
     (kind === 'onboarding' && teacher.qaJoinedOn?.slice(0,7) !== month))
  fail('该老师没有此质检任务。','This review is not assigned to the teacher.');
 const date = draft.date;
 const parsed = new Date(date + 'T00:00:00Z');
 if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) ||
     parsed.toISOString().slice(0,10) !== date || (teacher.qaJoinedOn && date < teacher.qaJoinedOn) ||
     (kind === 'monthly' && date.slice(0,7) !== month))
  fail('请核对上课日期。常规检查须属于所选月份，新老师的上课日期须在建档日或之后。','Check the class date. Monthly reviews must use the selected month. The class cannot predate the teacher profile.');
 const className = draft.className.trim();
 if (!className || !QA_RATINGS.some(([value]) => value === draft.rating))
  fail('请填写课程名称并选择评价。','Enter the class name and select an evaluation.');
 const record = {
  teacherId, month, kind, lesson, date, className,
  student: draft.student.trim(), rating: draft.rating, notes: draft.notes.trim(),
  checks: QA_CHECKS.map(([key]) => key).filter(key => draft.checks.includes(key)),
  updatedAt: new Date().toISOString(),
 };
 // Replace the snapshot once so shared sync sees a complete record.
 data.teacherQA = {...data.teacherQA,[slot.key]:record};
 return record;
}
