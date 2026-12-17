<script setup>
import {formatTime as clock} from './time-format.js';
import {ref,computed,watch} from 'vue';
import {teacherLabel} from './teachers.js';
import {summarizeSubjectSlots} from './availability-summary.js';
import {saudiClock,saudiOffsetMinutes} from './timezone-display.js';
import {tr,locale} from './i18n.js';
import {ChevronLeft,ChevronRight} from 'lucide-vue-next';
import {WEEKDAYS,cairoToday,weekday,effectiveSlots} from './payroll.js';
const props=defineProps({teachers:Array,records:Object,initialDate:String});
const emit=defineEmits(['teacher','date']);
const anchor=ref(props.initialDate||cairoToday()),subject=ref('英语');
const subjects=computed(()=>['英语','数学','阿拉伯语','三科',...new Set(props.teachers.map(t=>t.subject))].filter((s,i,a)=>a.indexOf(s)===i));
const addDays=(d,n)=>{const x=new Date(d+'T12:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);};
const days=computed(()=>{const d=anchor.value||cairoToday();return Array.from({length:7},(_,i)=>addDays(d,i-weekday(d)));});
const timeReferenceDate=computed(()=>anchor.value||cairoToday());
const mixedTimeOffsets=computed(()=>new Set(days.value.map(saudiOffsetMinutes)).size>1);
const matching=computed(()=>props.teachers.filter(t=>subject.value==='三科'?['英语','数学','阿拉伯语'].includes(t.subject):t.subject===subject.value));
const slots=(t,d)=>effectiveSlots(t,d,props.records[`${t.id}:${d}`]?.exceptions||[]);
const daySlots=computed(()=>days.value.map(d=>new Map(matching.value.map(t=>[t.id,new Set(slots(t,d))]))));
const times=computed(()=>{const values=daySlots.value.flatMap(map=>[...map.values()].flatMap(s=>[...s]));const first=Math.min(720,...values),last=Math.max(1260,...values);return Array.from({length:(last-first)/30+1},(_,i)=>first+i*30);});
const average=n=>n.toLocaleString('en-US',{maximumFractionDigits:2});
const slotSummary=computed(()=>summarizeSubjectSlots(matching.value,daySlots.value));
const boardCount=computed(()=>daySlots.value.reduce((n,map)=>n+[...map.values()].reduce((s,set)=>s+set.size,0),0));
const peopleAt=(index,time)=>matching.value.filter(t=>daySlots.value[index]?.get(t.id)?.has(time));
watch(anchor,d=>{if(d)emit('date',d);});
</script>
<template>
<section class="availability-boards">
 <div class="board-controls"><div class="segmented subject-tabs"><button v-for="s in subjects" :key="s" :class="{chosen:subject===s}" @click="subject=s">{{ tr(s) }}</button></div><div class="date-picker"><button :aria-label='tr("看板上一周")' @click="anchor=addDays(anchor||cairoToday(),-7)"><ChevronLeft :size="17"/></button><input :aria-label='tr("看板日期")' type="date" v-model="anchor"/><button :aria-label='tr("看板下一周")' @click="anchor=addDays(anchor||cairoToday(),7)"><ChevronRight :size="17"/></button></div><button class="secondary" @click="anchor=cairoToday()">{{ tr("本周") }}</button></div>
 <div class="board-intro"><span>{{ tr(days[0]) }}{{ tr(" 至 ") }}{{ tr(days[6]) }}{{ tr(" · 开罗时间") }}</span><span>{{ tr("显示有效开放时间，已计入指定日期排班及加时 / 请假等异常") }}</span></div>
 <section v-if="subject==='三科'" class="panel slot-summary"><div class="panel-title"><h2>{{locale==='en'?'Weekly slot summary':'本周 slot 汇总'}}</h2><span class="muted">{{locale==='en'?`Total: ${slotSummary.total} slots`:`全周合计 ${slotSummary.total} 个 slot`}}</span></div><div class="table-scroll"><table class="slot-summary-table"><thead><tr><th scope="col">{{tr('科目')}}</th><template v-for="(d,i) in days" :key="d"><th scope="col" :class="{weekend:i>=5,selected:anchor===d}">{{tr(WEEKDAYS[i])}}<small>{{d.slice(5)}}</small></th><th v-if="i===4" scope="col" class="summary-average">{{locale==='en'?'Workday avg.':'工作日日均'}}</th></template><th scope="col" class="summary-week-total">{{locale==='en'?'Week total':'全周合计'}}</th><th scope="col" class="summary-average">{{locale==='en'?'Weekly daily avg.':'一周日均'}}</th></tr></thead><tbody><tr v-for="row in slotSummary.rows" :key="row.subject"><th scope="row">{{tr(row.subject)}}</th><template v-for="(n,i) in row.daily" :key="i"><td :class="{weekend:i>=5}">{{n}}</td><td v-if="i===4" class="summary-average">{{average(row.workdayAverage)}}</td></template><td class="summary-week-total"><strong>{{row.total}}</strong></td><td class="summary-average">{{average(row.weeklyAverage)}}</td></tr></tbody><tfoot><tr><th scope="row">{{locale==='en'?'All subjects':'三科合计'}}</th><template v-for="(n,i) in slotSummary.daily" :key="i"><td><strong>{{n}}</strong></td><td v-if="i===4" class="summary-average"><strong>{{average(slotSummary.workdayAverage)}}</strong></td></template><td class="summary-week-total"><strong>{{slotSummary.total}}</strong></td><td class="summary-average"><strong>{{average(slotSummary.weeklyAverage)}}</strong></td></tr></tfoot></table></div><div class="table-footer">{{locale==='en'?'Each teacher’s effective 30-minute opening counts as one slot. Teachers available at the same time are counted separately. Workday average = Sunday–Thursday total ÷ 5; weekly daily average = week total ÷ 7. Zero-slot days are included; averages show up to 2 decimals.':'每位老师有效开放半小时计 1 个 slot，已计入临时安排及请假等异常。工作日日均 = 周日至周四合计 ÷ 5；一周日均 = 全周合计 ÷ 7，含无 slot 的日期，最多保留两位小数。'}}</div></section>
 <div v-if="mixedTimeOffsets" class="info-bar timezone-reference-note">{{locale==='en'?'This week crosses Egypt’s daylight-saving change. The Saudi time column uses the selected date ':'本周跨越埃及冬夏令时切换。沙特时间列按当前所选日期 '}}{{timeReferenceDate}}{{locale==='en'?' for comparison. Select another date above to view its time difference. All slot dates and stored times remain Cairo local time.':' 换算；选择其他日期可查看当天时差。课表日期和排班时段始终按开罗当地时间。'}}</div>
 <section class="panel board-matrix"><div class="panel-title"><h2>{{ tr(subject)+tr(' · 每半小时可用老师') }}</h2><span class="muted">{{ locale==='en' ? `This week: ${boardCount} teacher slots` : `本周 ${boardCount} 个老师 slot` }}</span></div><div class="table-scroll"><table class="availability-table subject-matrix"><thead><tr><th class="time-sticky saudi-time">{{locale==='en'?'Saudi time':'沙特时间'}}<small>{{locale==='en'?'As of ':'按 '}}{{timeReferenceDate.slice(5)}}</small></th><th class="time-sticky cairo-time">{{ tr("开罗时间") }}</th><th v-for="(d,i) in days" :key="d" :class="{weekend:i>=5,selected:anchor===d}"><button @click="anchor=d">{{ tr(WEEKDAYS[i]) }}<small>{{ tr(d.slice(5)) }}</small></button></th></tr></thead><tbody><tr v-for="time in times" :key="time"><th class="time-sticky saudi-time">{{saudiClock(timeReferenceDate,time,locale)}}<small>– {{saudiClock(timeReferenceDate,time+30,locale)}}</small></th><th class="time-sticky cairo-time">{{ tr(clock(time)) }}<small>– {{ tr(clock(time+30)) }}</small></th><td v-for="(d,i) in days" :key="d" :class="{weekend:i>=5}"><button v-for="t in peopleAt(i,time)" :key="t.id" class="matrix-teacher" @click="emit('teacher',t.id)">{{ teacherLabel(t) }}</button><span v-if="!peopleAt(i,time).length" class="empty-dash">—</span></td></tr></tbody></table></div><div class="table-footer"><span>{{ tr("有空表示排班开放，不代表尚未被学生预约。") }}</span></div></section>
</section>
</template>
