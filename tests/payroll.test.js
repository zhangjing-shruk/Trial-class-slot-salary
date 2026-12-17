import test from 'node:test';import assert from 'node:assert/strict';import {calculate,slotsFor,scheduleFor,saveDateSchedule} from '../src/payroll.js';
const t={rate:150,currency:'EGP',schedules:[{effective:'2026-01-01',ranges:[{day:0,start:'16:00',end:'21:00'}]}]};
test('user example: 10 slots, 4 completed, total 925',()=>{const p=calculate(t,'2026-10-25',{completed:4});assert.equal(p.total,925);assert.equal(p.lesson,300);assert.equal(p.compensation,225);assert.equal(p.bonus,400);});
test('leave removes both pay and evening bonus',()=>{const p=calculate(t,'2026-10-25',{completed:4,exceptions:[{kind:'leave',start:'19:00',end:'21:00'}]});assert.equal(p.slots.length,6);assert.equal(p.total,575);});
test('separate half-hours do not earn an hour bonus',()=>{const p=calculate({...t,schedules:[]},'2026-10-25',{exceptions:[{kind:'add',start:'17:00',end:'17:30'},{kind:'add',start:'19:00',end:'19:30'}]});assert.equal(p.bonus,0);});
test('90 contiguous evening minutes earns only one hour',()=>assert.equal(calculate({...t,schedules:[]},'2026-10-25',{exceptions:[{kind:'add',start:'17:00',end:'18:30'}]}).bonus,100));
test('JOD never receives evening bonus',()=>assert.equal(calculate({...t,currency:'JOD'},'2026-10-25').bonus,0));
test('historical schedule stays effective before new revision',()=>{const teacher={...t,schedules:[...t.schedules,{effective:'2026-11-01',ranges:[]}]};assert.equal(calculate(teacher,'2026-10-25').slots.length,10);assert.equal(calculate(teacher,'2026-11-01').slots.length,0);});
test('completed count cannot exceed available slots',()=>assert.throws(()=>calculate(t,'2026-10-25',{completed:11})));
test('overlap and non half-hour times rejected',()=>{assert.throws(()=>slotsFor([{start:'16:15',end:'17:00'}]));assert.throws(()=>slotsFor([{start:'16:00',end:'17:00'},{start:'16:30',end:'18:00'}]));});
test('add overlaps do not double count; leave takes priority',()=>assert.equal(calculate(t,'2026-10-25',{exceptions:[{kind:'add',start:'20:00',end:'22:00'},{kind:'leave',start:'20:30',end:'21:30'}]}).slots.length,10));
test('zero completed is a valid saved result, with adjustments',()=>assert.equal(calculate(t,'2026-10-25',{completed:0,adjustments:[{amount:-25}]}).total,750));

test('JOD retains half-pay compensation and no evening bonus',()=>{const p=calculate({...t,rate:20,currency:'JOD'},'2026-10-25',{completed:4});assert.equal(p.lesson,40);assert.equal(p.compensation,30);assert.equal(p.bonus,0);assert.equal(p.total,70);});

const fridayTeacher=()=>({...t,schedules:[{effective:'2026-01-01',ranges:[{day:5,start:'16:00',end:'21:00'}]}]});
test('Friday fixed schedule is used when no date override exists',()=>assert.equal(calculate(fridayTeacher(),'2026-10-23').slots.length,10));
test('one Friday override replaces fixed schedule without affecting next week',()=>{const teacher=fridayTeacher();saveDateSchedule(teacher,'2026-10-23',[{start:'18:00',end:'20:00'}],'本周调整');assert.equal(calculate(teacher,'2026-10-23',{completed:2}).total,425);assert.equal(calculate(teacher,'2026-10-30').slots.length,10);});
test('explicitly empty date schedule closes a day with fixed slots',()=>{const teacher=fridayTeacher();saveDateSchedule(teacher,'2026-10-23',[],'当天不开');assert.equal(calculate(teacher,'2026-10-23').total,0);delete teacher.dateSchedules['2026-10-23'];assert.equal(scheduleFor(teacher,'2026-10-23').length,1);});
test('Saturday temporary slots work without any fixed template',()=>{const teacher={...t,schedules:[]};saveDateSchedule(teacher,'2026-10-24',[{start:'17:00',end:'18:30'}],'临时安排');const p=calculate(teacher,'2026-10-24',{completed:1});assert.equal(p.slots.length,3);assert.equal(p.total,250);});
test('date schedule still applies add and leave exceptions',()=>{const teacher=fridayTeacher();saveDateSchedule(teacher,'2026-10-23',[{start:'17:00',end:'19:00'}],'本周安排');const p=calculate(teacher,'2026-10-23',{completed:2,exceptions:[{kind:'add',start:'19:00',end:'21:00'},{kind:'leave',start:'18:00',end:'19:00'}]});assert.equal(p.slots.length,6);assert.equal(p.bonus,300);assert.equal(p.total,600);});
test('invalid date schedules do not overwrite an existing valid schedule',()=>{const teacher=fridayTeacher();saveDateSchedule(teacher,'2026-10-23',[],'休息');assert.throws(()=>saveDateSchedule(teacher,'2026-10-23',[{start:'17:15',end:'19:00'}],'错误'));assert.deepEqual(scheduleFor(teacher,'2026-10-23'),[]);assert.throws(()=>saveDateSchedule(teacher,'2026-10-23',[],'变更',true));});

const hourly={rate:270,currency:'EGP',payMode:'hourly',schedules:[{effective:'2026-01-01',ranges:[{day:1,start:'12:00',end:'16:00'}]}]};
test('hourly teacher earns 1080 for four open hours regardless of completed lessons',()=>{for(const completed of [0,2,8]){const p=calculate(hourly,'2026-10-26',{completed});assert.equal(p.total,1080);assert.equal(p.hourlyPay,1080);assert.equal(p.paidHours,4);assert.equal(p.lesson,0);assert.equal(p.compensation,0);assert.equal(p.halfPaySlots,0);assert.equal(p.completed,completed);}});
test('hourly mode never awards evening bonus, including newly added evening slots',()=>{const p=calculate(hourly,'2026-10-26',{completed:2,exceptions:[{kind:'add',start:'17:00',end:'19:00'}]});assert.equal(p.paidHours,6);assert.equal(p.total,1620);assert.equal(p.bonus,0);assert.equal(p.bonusHours,0);});
test('hourly mode handles half-hour leave, added slots and manual adjustments',()=>{const p=calculate(hourly,'2026-10-26',{completed:3,exceptions:[{kind:'leave',start:'12:00',end:'12:30'},{kind:'add',start:'16:00',end:'17:00'}],adjustments:[{amount:-15}]});assert.equal(p.paidHours,4.5);assert.equal(p.hourlyPay,1215);assert.equal(p.total,1200);});
test('hourly mode still validates completed lesson count',()=>assert.throws(()=>calculate(hourly,'2026-10-26',{completed:9})));
test('hourly mode no schedule means no wage, and standard slot mode remains unchanged',()=>{assert.equal(calculate(hourly,'2026-10-20').total,0);assert.equal(calculate(t,'2026-10-25',{completed:4}).total,925);});

test('the December 20 cutoff changes which bonus applies to each payroll date', () => {
 const teacher = {...t, schedules: []};
 const record = {exceptions: [{kind:'add',start:'16:00',end:'21:00'}]};
 assert.equal(calculate(teacher, '2026-12-19', record).bonus, 400);
 assert.equal(calculate(teacher, '2026-12-20', record).bonus, 100);
});

test('the new bonus counts only whole excess hours inside the window in both pay modes', () => {
 const date = '2026-12-20';
 const ranges = [{start:'10:30',end:'13:00'}, {start:'18:00',end:'21:30'}];
 const teacher = {...t, schedules: [], dateSchedules: {[date]: {ranges}}};
 assert.equal(calculate(teacher, date).bonus, 100);
 const jodHourly = {...teacher, currency:'JOD', payMode:'hourly', rate:20};
 const pay = calculate(jodHourly, date);
 assert.equal(pay.bonus, 1.3);
 assert.equal(pay.total, 121.3);
 const halfHourLeft = {exceptions:[{kind:'leave',start:'12:30',end:'13:00'}]};
 assert.equal(calculate(jodHourly, date, halfHourLeft).bonus, 0);
});

test('a teacher absence cancels the new daily bonus even outside the bonus window', () => {
 const date = '2026-12-20';
 const teacher = {...hourly, schedules: [], dateSchedules: {[date]: {ranges:[{start:'10:30',end:'17:00'}]}}};
 const record = {exceptions:[{kind:'absent',start:'10:30',end:'11:00'}]};
 const pay = calculate(teacher, date, record);
 assert.equal(pay.bonus, 0);
 assert.equal(pay.hourlyPay, 1620);
});

test('a zero-value manual absence cancels only the opening bonus', () => {
 const date = '2026-12-20';
 const teacher = {...hourly, schedules: [], dateSchedules: {[date]: {ranges:[{start:'11:00',end:'17:00'}]}}};
 const other = {kind:'other', amount:-25, reason:'老师缺席相关核对'};
 const record = {adjustments:[other]};
 assert.equal(calculate(teacher, date, record).bonus, 200);
 const pay = calculate(teacher, date, {adjustments:[other, {kind:'absent',amount:0,reason:''}]});
 assert.equal(pay.bonus, 0);
 assert.equal(pay.hourlyPay, 1620);
 assert.equal(pay.total, 1595);
});
