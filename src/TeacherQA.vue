<script setup>
import {computed,nextTick,ref} from 'vue';
import {ChevronLeft,ChevronRight,Download,X} from 'lucide-vue-next';
import {locale,tr} from './i18n.js';
import {cairoToday} from './payroll.js';
import {teacherLabel} from './teachers.js';
import {QA_CHECKS,QA_RATINGS,qaRoster,qaSlots,qaWatchlist,followUpSlot,saveTeacherQA} from './teacher-qa.js';
import {teacherQAImage} from './teacher-qa-image.js';

const props=defineProps({data:{type:Object,required:true},connected:Boolean,syncReview:{type:Function,required:true}});
const en=computed(()=>locale.value==='en');
const say=(zh,english)=>en.value?english:zh;
const month=ref(cairoToday().slice(0,7)),kind=ref('monthly'),query=ref('');
const editor=ref(null),dialog=ref(null),form=ref(null),error=ref(''),exporting=ref(false),savingReview=ref(false);
const roster=computed(()=>qaRoster(props.data,month.value));
const newcomers=computed(()=>roster.value.filter(t=>t.qaJoinedOn?.slice(0,7)===month.value));
const watchlist=computed(()=>qaWatchlist(props.data));
const matches=teacher=>teacherLabel(teacher).toLowerCase().includes(query.value.trim().toLowerCase());
const filteredWatchlist=computed(()=>watchlist.value.filter(({teacher})=>matches(teacher)));
const followUpHistory=computed(()=>Object.entries(props.data.teacherQA||{})
 .filter(([,record])=>record.kind==='followup'&&record.month===month.value)
 .flatMap(([key,record])=>{
  const teacher=props.data.teachers.find(t=>t.id===record.teacherId);
  return teacher&&matches(teacher)?[{teacher,slot:{key,id:record.followUpId,kind:record.kind,record}}]:[];
 })
 .sort((a,b)=>b.slot.record.qaDate.localeCompare(a.slot.record.qaDate)));
const cohort=computed(()=>kind.value==='onboarding'?newcomers.value:roster.value);
const rows=computed(()=>cohort.value.map(teacher=>({teacher,slots:qaSlots(props.data,teacher,month.value,kind.value)})));
const filteredRows=computed(()=>rows.value.filter(({teacher})=>teacherLabel(teacher).toLowerCase().includes(query.value.trim().toLowerCase())));
const total=computed(()=>rows.value.reduce((sum,row)=>sum+row.slots.length,0));
const done=computed(()=>rows.value.reduce((sum,row)=>sum+row.slots.filter(slot=>slot.record).length,0));
const slotName=slot=>slot.kind==='followup'?say('跟进 QA','Follow-up QA'):slot.kind==='monthly'?say('常规检查','Monthly QA'):say(`第 ${slot.lesson} 节课`,`Class ${slot.lesson}`);
const ratingName=key=>QA_RATINGS.find(([id])=>id===key)?.[en.value?2:1];
const isReadOnly=computed(()=>Boolean(editor.value?.teacher.deletedAt));

function shiftMonth(amount){
 const day=new Date((month.value||cairoToday().slice(0,7))+'-01T12:00:00Z');
 day.setUTCMonth(day.getUTCMonth()+amount);
 month.value=day.toISOString().slice(0,7);
}

async function openReview(teacher,slot){
 const current=cairoToday();
 const date=slot.kind==='followup'||current.startsWith(month.value)?current:(teacher.qaJoinedOn?.startsWith(month.value)?teacher.qaJoinedOn:month.value+'-01');
 editor.value={teacher,slot,month:slot.kind==='followup'?(slot.record?.month||current.slice(0,7)):month.value};
 form.value=slot.record?reviewForm(slot.record):{date,qaDate:current,replayUrl:'',student:'',rating:'',notes:'',checks:[]};
 error.value='';
 await nextTick();
 dialog.value?.showModal();
}

function openFollowUp(teacher){
 return openReview(teacher,followUpSlot(props.data,teacher.id,crypto.randomUUID()));
}

function reviewForm(record){
 return {...record,qaDate:record.qaDate||'',replayUrl:record.replayUrl||'',checks:[...record.checks]};
}

async function save(){
 if(savingReview.value||!needsSave.value)return;
 error.value='';
 savingReview.value=true;
 try {
  if(!props.connected)throw Error(say('共享数据尚未连接，请连接后保存。','Connect to shared data before saving.'));
  const {teacher,slot,month}=editor.value;
  if(props.data.teacherQA?.[slot.key]?.updatedAt!==(editor.value.pendingUpdatedAt??slot.record?.updatedAt))
   throw Error(say('这条质检记录已更新，请重新打开后再编辑。','This QA record has changed. Reopen it before editing.'));
  const record=saveTeacherQA(props.data,teacher.id,month,slot.kind,slot.lesson,{...form.value,language:locale.value},slot.id);
  editor.value.pendingUpdatedAt=record.updatedAt;
  await props.syncReview();
  editor.value={teacher,month:record.month,slot:{...slot,record}};
  form.value=reviewForm(record);
 } catch (failure) {
  error.value=failure.message;
 } finally {
  savingReview.value=false;
 }
}

async function download(){
 const {teacher,slot}=editor.value;
 if(!slot.record||needsSave.value||exporting.value)return;
 exporting.value=true;
 error.value='';
 try {
  const blob=await teacherQAImage(teacherLabel(teacher),slot.record,en.value);
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;
  link.download=`${teacherLabel(teacher).replace(/[\\/:*?"<>|]/g,'_')}_QA_${slot.record.qaDate||slot.record.date}_${slot.kind}-${slot.lesson??slot.id}.png`;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }catch{
  error.value=say('图片导出失败，请重试。','Could not export the image. Try again.');
 }finally{
  exporting.value=false;
 }
}
const savedVersion=computed(()=>editor.value?.slot.record);
const hasChanges=computed(()=>{
 const saved=savedVersion.value;
 if(!saved || !form.value)return false;
 const baseline=reviewForm(saved);
 return ['date','qaDate','replayUrl','student','rating','notes','checks'].some(field=>JSON.stringify(baseline[field])!==JSON.stringify(form.value[field]));
});
const needsSave=computed(()=>!savedVersion.value||hasChanges.value||Boolean(editor.value?.pendingUpdatedAt));

function openDatePicker(event){
 try{event.currentTarget.showPicker?.();}catch{}
}
</script>

<template>
 <section class="qa-board">
  <div class="qa-toolbar">
   <div class="segmented">
    <button :class="{chosen:kind==='monthly'}" @click="kind='monthly'">{{ say('月常规检查','Monthly QA') }} · {{roster.length}}</button>
    <button :class="{chosen:kind==='onboarding'}" @click="kind='onboarding'">{{ say('当月新老师','New teachers') }} · {{newcomers.length}}</button>
    <button :class="{chosen:kind==='followup'}" @click="kind='followup'">{{say('黄名单-待改进','Watchlist · Needs Improvement')}} · {{watchlist.length}}</button>
   </div>
   <div class="date-picker">
    <button :aria-label="say('上个月','Previous month')" @click="shiftMonth(-1)"><ChevronLeft :size="17"/></button>
    <input type="month" required :aria-label="say('质检月份','QA month')" :value="month" @change="month=$event.target.value || cairoToday().slice(0,7)"/>
    <button :aria-label="say('下个月','Next month')" @click="shiftMonth(1)"><ChevronRight :size="17"/></button>
   </div>
   <button class="secondary" @click="month=cairoToday().slice(0,7)">{{say('本月','This month')}}</button>
  </div>
  <section v-if="kind==='followup'" class="panel">
   <div class="panel-title qa-panel-title">
    <div><h2>{{say('重点跟进','Priority follow-up')}}</h2>
     <p>{{say('名单跨月延续。最近一次待改进后，累计两次一般或优秀即可移出。','The watchlist carries across months. Two subsequent Average or Excellent ratings clear the latest Needs Improvement rating.')}}</p></div>
   </div>
   <div class="qa-search"><input v-model="query" type="search" :aria-label="say('搜索老师姓名或 ID','Search by teacher name or ID')" :placeholder="say('搜索老师姓名或 ID…','Search by teacher name or ID…')"/></div>
   <div v-if="filteredWatchlist.length" class="table-scroll">
    <table class="qa-table">
     <thead><tr><th scope="col">{{say('老师','Teacher')}}</th><th scope="col">{{say('最近待改进日期','Latest Needs Improvement date')}}</th><th scope="col">{{say('达标次数','Qualifying QA checks')}}</th><th scope="col">{{say('操作','Action')}}</th></tr></thead>
     <tbody><tr v-for="{teacher,trigger,passed} in filteredWatchlist" :key="teacher.id">
      <th scope="row">{{teacherLabel(teacher)}}</th><td>{{trigger.qaDate||trigger.date}}</td><td class="qa-progress">{{passed}} / 2</td>
      <td><button class="secondary" @click="openFollowUp(teacher)">{{say('新增跟进 QA','Add follow-up QA')}}</button></td>
     </tr></tbody>
    </table>
   </div>
   <p v-else class="qa-empty">{{watchlist.length?say('没有符合搜索条件的老师。','No matching teachers.'):say('当前没有待跟进的老师。','No teachers currently need follow-up.')}}</p>
   <details v-if="followUpHistory.length" class="qa-history">
    <summary>{{say('当月跟进记录','Follow-up history for selected month')}} · {{followUpHistory.length}}</summary>
    <ul><li v-for="{teacher,slot} in followUpHistory" :key="slot.key">
     <span>{{teacherLabel(teacher)}} · {{slot.record.qaDate}} · {{ratingName(slot.record.rating)}}</span>
     <button class="secondary" @click="openReview(teacher,slot)">{{say('查看记录','View QA')}}</button>
    </li></ul>
   </details>
  </section>
  <section v-else class="panel">
   <div class="panel-title qa-panel-title">
    <div><h2>{{kind==='monthly'?say('月常规检查','Monthly QA'):say('当月新老师 · 首三节课','New teachers · First three classes')}}</h2>
     <p>{{kind==='monthly'?say('每位体验课老师每月检查一次。','One QA check per trial teacher per month.'):say('按老师建档月份分组，分别记录前三节课。','Grouped by profile creation month, with a QA check for each of the first three classes.')}}</p></div>
    <strong class="qa-progress">{{say('已完成','Completed')}} {{done}} / {{total}}</strong>
   </div>
   <div v-if="rows.length" class="qa-search"><input v-model="query" type="search" :aria-label="say('搜索老师姓名或 ID','Search by teacher name or ID')" :placeholder="say('搜索老师姓名或 ID…','Search by teacher name or ID…')"/></div>
   <div v-if="filteredRows.length" class="table-scroll">
    <table class="qa-table">
     <thead><tr><th scope="col">{{say('老师','Teacher')}}</th><th scope="col">{{say('进度','Progress')}}</th><th v-for="lesson in kind==='monthly'?1:3" :key="lesson" scope="col">{{slotName({kind,lesson})}}</th></tr></thead>
     <tbody>
      <tr v-for="{teacher,slots} in filteredRows" :key="teacher.id">
       <th scope="row"><strong>{{teacherLabel(teacher)}}</strong><small>{{tr(teacher.subject)}}<template v-if="kind==='onboarding'"> · {{teacher.qaJoinedOn}}</template></small></th>
       <td><strong class="qa-progress">{{slots.filter(slot=>slot.record).length}} / {{slots.length}}</strong></td>
       <td v-for="slot in slots" :key="slot.key">
        <button v-if="slot.record || !teacher.deletedAt" class="secondary" @click="openReview(teacher,slot)">{{slot.record?say('查看记录','View QA'):say('质检','QA')}}</button>
        <small v-if="slot.record">{{slot.record.date}} · {{ratingName(slot.record.rating)}}</small>
       </td>
      </tr>
     </tbody>
    </table>
   </div>
   <p v-else class="qa-empty">{{rows.length?say('没有符合搜索条件的老师。','No matching teachers.'):kind==='monthly'?say('暂无老师可质检。','No teachers to QA.'):say('本月暂无新建档老师。','No teacher profiles were created this month.')}}</p>
  </section>

  <Teleport to="body">
   <dialog v-if="editor" ref="dialog" class="qa-dialog" aria-labelledby="qa-review-title" @cancel="savingReview && $event.preventDefault()" @close="editor=null">
    <header>
     <h2 id="qa-review-title">{{slotName(editor.slot)}}</h2>
     <p>{{teacherLabel(editor.teacher)}} · {{editor.month}}</p>
     <button type="button" class="qa-close" :disabled="savingReview" :aria-label="say('关闭','Close')" @click="dialog.close()"><X :size="20"/></button>
    </header>
    <form @submit.prevent="save">
     <fieldset :disabled="isReadOnly||savingReview" class="qa-fields">
      <label>{{say('上课日期','Class date')}}<input v-model="form.date" type="date" required/></label>
      <label>{{say('QA 日期','QA date')}}<input v-model="form.qaDate" type="date" required @dblclick="openDatePicker"/></label>
      <label class="qa-wide">{{say('课程回放链接','Class replay link')}}<input v-model.trim="form.replayUrl" type="url" inputmode="url" maxlength="4096" :required="!savedVersion?.className" placeholder="https://…"/></label>
      <label>{{say('学生名字','Student name')}}<input v-model="form.student" maxlength="100"/></label>
      <label>{{say('课堂评价','Class evaluation')}}<select v-model="form.rating" required><option disabled value="">{{say('请选择','Select…')}}</option><option v-for="[id,zh,english] in QA_RATINGS" :key="id" :value="id">{{say(zh,english)}}</option></select></label>
      <label class="qa-wide">{{say('反馈与建议','Notes and feedback')}}<textarea v-model="form.notes" rows="9" maxlength="1500" :placeholder="say('记录课堂表现及下一步改进建议','Describe the lesson and what to improve next')"/></label>
      <fieldset class="qa-wide qa-checklist"><legend>{{say('课堂检查项','Lesson checklist')}}</legend>
       <label v-for="[id,zh,english] in QA_CHECKS" :key="id"><input v-model="form.checks" type="checkbox" :value="id"/>{{say(zh,english)}}</label>
      </fieldset>
     </fieldset>
     <p v-if="error" class="error" role="alert">{{error}}</p>
     <footer>
      <button v-if="needsSave && !isReadOnly" class="primary" type="submit" :disabled="savingReview">{{savingReview?say('保存中…','Saving…'):say('保存质检','Save QA')}}</button>
      <button v-else-if="savedVersion" type="button" class="primary" :disabled="exporting" @click="download"><Download :size="15"/>{{say('输出图片','Export image')}}</button>
     </footer>
    </form>
   </dialog>
  </Teleport>
 </section>
</template>

<style scoped>
.qa-toolbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:20px}
.qa-toolbar input{width:140px;padding-inline:6px}
.qa-panel-title{gap:16px}.qa-panel-title p{margin-top:7px;color:#61776a}
.qa-progress{color:#176d54;font-variant-numeric:tabular-nums;white-space:nowrap}
.qa-search{padding:0 22px 16px}.qa-search input{width:min(100%,290px)}
.qa-table tbody th{background:white;color:#253730;font-size:12px}
.qa-table td small,.qa-table th small{display:block;margin-top:6px;color:#667b70}
.qa-empty{padding:32px 22px;color:#61776a}
.qa-history{padding:18px 22px;border-top:1px solid #e4ebe6}.qa-history summary{cursor:pointer;color:#176d54;font-weight:600}
.qa-history ul{padding:0;list-style:none}.qa-history li{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:8px 0}
.qa-dialog{padding:0;border:1px solid #dce8df;border-radius:13px;color:#253730;width:min(640px,calc(100vw - 28px));max-height:calc(100dvh - 36px);margin:auto;overflow:auto}
.qa-dialog::backdrop{background:#172b2366}
.qa-dialog header{background:#176d54;color:white;padding:23px 26px;position:relative}
.qa-dialog header h2{font-size:21px}.qa-dialog header p{margin-top:6px;color:#e3f0e8}
.qa-close{position:absolute;right:16px;top:16px;color:white;padding:6px}
.qa-dialog form{padding:24px 26px}.qa-fields,.qa-checklist{border:0;margin:0;padding:0;min-width:0}
.qa-fields{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.qa-fields>label{display:grid;align-content:start;gap:6px;font-weight:600}
.qa-fields :is(input:not([type=checkbox]),select,textarea){width:100%;font-weight:400}
.qa-fields textarea{padding:10px;border:1px solid #dce5de;border-radius:6px;resize:vertical;font:inherit}
.qa-wide{grid-column:1/-1}.qa-checklist legend{margin-bottom:9px;font-weight:600}
.qa-checklist label{display:flex;gap:8px;align-items:center;width:fit-content;max-width:100%;min-height:32px;margin-bottom:5px}
.qa-checklist input[type=checkbox]{width:14px;height:14px;min-height:0;flex:none;margin:0}
.qa-dialog footer{display:flex;justify-content:flex-end;gap:9px;margin-top:18px}.qa-dialog footer button{display:inline-flex;align-items:center;gap:6px}
@media(max-width:485px){.qa-fields{grid-template-columns:1fr}.qa-dialog form{padding:17px}}
</style>
