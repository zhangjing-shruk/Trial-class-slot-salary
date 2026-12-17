import {QA_CHECKS,QA_RATINGS} from './teacher-qa.js';

export async function teacherQAImage(teacher, record, en) {
 await document.fonts.ready;
 const width=750, inset=40, lineHeight=28;
 const canvas=document.createElement('canvas');
 const context=canvas.getContext('2d');
 const font=(size,bold=false)=>`${bold?'600':'400'} ${size}px system-ui, sans-serif`;
 function wrap(value,size) {
  context.font=font(size);
  return String(value || '—').split('\n').flatMap(paragraph=>{
   const lines=[];
   let line='';
   for(const character of paragraph) {
    if(line && context.measureText(line+character).width>width-inset*2) {
     lines.push(line);
     line='';
    }
    line+=character;
   }
   return [...lines,line];
  });
 }
 const rating=QA_RATINGS.find(([key])=>key===record.rating)?.[en?2:1];
 const fields=[
  [en?'Teacher':'教师',teacher],
  [en?'Class date':'上课日期',record.date],
  ...(record.qaDate?[[en?'QA date':'QA 日期',record.qaDate]]:[]),
  ...(record.replayUrl?[[en?'Class replay link':'课程回放链接',record.replayUrl]]:
    record.className?[[en?'Class name':'课程名称',record.className]]:[]),
  ...(record.student?[[en?'Student':'学生',record.student]]:[]),
  [en?'Evaluation':'课堂评价',rating],
  [en?'Notes':'反馈与建议',record.notes],
 ].map(([label,value])=>[label,wrap(value,20)]);
 const checks=QA_CHECKS.map(([key,zh,english])=>wrap(`${record.checks.includes(key)?'✓':'○'}  ${en?english:zh}`,19));
 const height=180+fields.reduce((n,[,lines])=>n+34+lineHeight*lines.length,0)
  +checks.reduce((n,lines)=>n+lineHeight*lines.length,0);
 canvas.width=width*2;
 canvas.height=height*2;
 context.scale(2,2);
 context.fillStyle='#fff';
 context.fillRect(0,0,width,height);
 context.fillStyle='#176d54';
 context.fillRect(0,0,width,100);
 function draw(value,y,size,color='#253730',bold=false) {
  context.font=font(size,bold);
  context.fillStyle=color;
  context.fillText(value,inset,y);
 }
 draw(en?'Trial class QA feedback':'体验课质检反馈',48,28,'#fff',true);
 const type=record.kind==='onboarding'
  ? (en?`New teacher · Class ${record.lesson}`:`新老师 · 第 ${record.lesson} 节课`)
  : record.kind==='followup'?(en?'Follow-up QA':'跟进 QA'):(en?'Monthly QA':'月常规检查');
 draw(`${record.month}  ·  ${type}`,77,16,'#e4f2eb');
 let y=130;
 for(const [label,lines] of fields) {
  draw(label,y,15,'#406452',true);
  y+=28;
  for(const line of lines) {
   draw(line,y,20);
   y+=lineHeight;
  }
  y+=6;
 }
 draw(en?'Lesson checklist':'课堂检查项',y,15,'#406452',true);
 y+=28;
 for(const lines of checks)for(const line of lines) {
  draw(line,y,19);
  y+=lineHeight;
 }
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNG export failed')),'image/png'));
}
