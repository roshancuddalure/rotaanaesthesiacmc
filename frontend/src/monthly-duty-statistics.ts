import './monthly-duty-statistics.css';
import {getMonthlyDutyStatistics, type MonthlyDutyStatistics, type MonthlyDutyPerson, type MonthlyDutyEntry} from './services/api';
import {esc} from './ui';
import {onDataChange} from './data-sync';
import {auditReportLinks} from './extra-duty';
import {renderAnalysisBars} from './analysis-charts';

export function monthlyStatisticsPlaceholder(): string {
  return '<section class="panel" data-monthly-statistics><h3>Monthly duty report</h3><p role="status">Loading saved duty statistics...</p></section>';
}

/** Exact saved-month report source; no second analytics cache. */
export function mountMonthlyStatistics(root: HTMLElement, initialMonth: string, monthChanged: (month: string) => void): () => void {
  let data: MonthlyDutyStatistics | null = null, month=initialMonth, sequence=0, stopped=false;
  let controller: AbortController | undefined;
  root.innerHTML = `<h3>Monthly duty report</h3><p>Individual totals and the complete duty register use the same source as the final Excel and printable audit report.</p>
    <div class="form-grid"><label>Report month<input type="month" data-stats-month value="${esc(month)}"></label><button type="button" data-stats-refresh>Refresh saved duties</button></div>
    <p role="status" aria-live="polite" data-stats-status>Loading saved statistics...</p>
    <div data-stats-filters hidden><div class="form-grid">
    <label>Find person<input type="search" data-stats-search placeholder="Name"></label>
    <label>Unit<select data-stats-unit aria-label="Report unit"></select></label>
    <label>Call level<select data-stats-level aria-label="Report call level"></select></label>
    <label>Duty type<select data-stats-duty aria-label="Report duty type"></select></label>
    <label>From date<input type="date" data-stats-from></label><label>Until date<input type="date" data-stats-until></label>
    </div><button type="button" class="quiet-button" data-stats-reset>Clear filters</button><p>Filters apply to both tables and charts below. Downloads always contain the complete saved month.</p></div>
    <div data-stats-results></div><div data-stats-downloads>${auditReportLinks(month)}</div>`;
  const q=<T extends HTMLElement>(selector:string)=>root.querySelector<T>(selector)!;
  const value=(selector:string)=>(q<HTMLInputElement|HTMLSelectElement>(selector).value);
  function optionList(selector:string, items:{key:string;label:string}[], all:string) {
    const select=q<HTMLSelectElement>(selector),previous=select.value;
    select.innerHTML=`<option value="">${esc(all)}</option>`+items.map(i=>`<option value="${esc(i.key)}">${esc(i.label)}</option>`).join('');
    if(items.some(i=>i.key===previous))select.value=previous;
  }
  function render() {
    if(!data)return;
    const search=value('[data-stats-search]').trim().toLocaleLowerCase(),unit=value('[data-stats-unit]'),level=value('[data-stats-level]'),duty=value('[data-stats-duty]'),from=value('[data-stats-from]'),until=value('[data-stats-until]');
    const filtered=!!(search||unit||level||duty||from||until);
    const matches=(e:MonthlyDutyEntry)=>(!search||(e.person??'').toLocaleLowerCase().includes(search))&&(!unit||e.unit===unit)&&(!level||e.call_level===level)&&(!duty||e.duty_type===duty)&&(!from||e.date>=from)&&(!until||e.date<=until);
    const entries=data.register.filter(matches);
    const summaries=new Map<string,MonthlyDutyPerson>();
    data.people.filter(p=>(!search||p.name.toLocaleLowerCase().includes(search))&&(!unit||p.unit===unit)&&(!level||p.call_level===level)).forEach(p=>summaries.set(p.person_id,{...p,unknown_hours_duties:0,total:0,hours24:0,regular:0,hours:0,weekend:0,holidays:0,ordinary:0,extra:0,duty_type_counts:{}}));
    for(const entry of entries){
      if(!entry.person_id||!entry.assignment_id)continue;
      if(!summaries.has(entry.person_id)){
        const person=data.people.find(p=>p.person_id===entry.person_id);
        if(person)summaries.set(person.person_id,{...person,unknown_hours_duties:0,total:0,hours24:0,regular:0,hours:0,weekend:0,holidays:0,ordinary:0,extra:0,duty_type_counts:{}});
      }
      const p=summaries.get(entry.person_id);if(!p)continue;
      p.unknown_hours_duties+=Number(entry.hours===null);p.total++;p.hours24+=Number(entry.is_24hr);p.regular+=Number(!entry.is_24hr);p.hours+=entry.hours??0;p.weekend+=Number(entry.weekend);p.holidays+=Number(entry.holiday);p.extra+=Number(entry.category==='Extra');p.ordinary+=Number(entry.category==='Ordinary');p.duty_type_counts[entry.duty_type]=(p.duty_type_counts[entry.duty_type]??0)+1;
    }
    const people=[...summaries.values()].filter(p=>!(duty||from||until)||p.total>0);
    const assigned=entries.filter(e=>e.assignment_id),hours=assigned.reduce((n,e)=>n+(e.hours??0),0);
    const table=(caption:string,headers:string[],rows:(string|number|null)[][])=>`<div class="table-scroll"><table><caption>${esc(caption)}</caption><thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${cell===null?'Unavailable':esc(String(cell))}</td>`).join('')}</tr>`).join('')||`<tr><td class="empty" colspan="${headers.length}">No matching records.</td></tr>`}</tbody></table></div>`;
    const aggregate=(key:'call_level'|'unit'|'duty_label')=>{const counts=new Map<string,number>();assigned.forEach(e=>{const name=e[key]||'Unspecified';counts.set(name,(counts.get(name)??0)+1)});return [...counts].map(([label,total])=>({label,total}))};
    const levels=new Map<string,number[]>();people.forEach(p=>levels.set(p.call_level,[...(levels.get(p.call_level)??[]),p.total]));
    const types=data.by_duty_type.filter(t=>!duty||t.key===duty);
    const fields:(keyof MonthlyDutyPerson)[]=['name','call_level','unit','total','hours24','regular','hours','weekend','holidays','ordinary','extra','available_days','unknown_hours_duties'];
    q('[data-stats-results]').innerHTML=`<p><strong>Saved rota: ${esc(data.period_status)}</strong> | ${data.allocation_mode==='availability'?'Availability-based fairness':'Equal duty counts'}. ${filtered?'Filtered figures':'Complete month'}: <strong>${assigned.length} duties</strong> / ${hours.toFixed(1)} known hours / ${entries.length-assigned.length} unassigned slots.</p>
      ${data.availability_error?'<p role="alert">Available days could not be calculated. Duty counts remain available.</p>':''}
      ${data.duplicate_person_slot_assignments.length?'<p role="alert">Repeated assignments exist for the same person and slot. Check the saved rota; each assignment record is listed separately.</p>':''}
      <p>${assigned.some(e=>e.hours===null)?'Some saved duty timings are missing or invalid; known hours exclude those duties. ':''}24-hour duties use their saved flag. Regular duties and hours use the saved timing rules. Weekend and holiday counts can overlap. Available days describe the complete month and include half-day leave as 0.5.</p>
      <div class="monthly-duty-charts"><section class="panel"><h4>Duties by call level</h4>${renderAnalysisBars(aggregate('call_level'),'Duties by call level')}</section><section class="panel"><h4>Duties by unit</h4>${renderAnalysisBars(aggregate('unit'),'Duties by unit')}</section><section class="panel"><h4>Duties by duty type</h4>${renderAnalysisBars(aggregate('duty_label'),'Duties by duty type')}</section></div>
      ${table('Duty count range within each call level',['Call level','People','Minimum','Maximum','Gap'],[...levels].map(([label,counts])=>[label,counts.length,Math.min(...counts),Math.max(...counts),Math.max(...counts)-Math.min(...counts)]))}
      <h4>Individual duty statistics</h4><p>Counts below match the filtered register. Available days remain the complete-month context.</p>
      ${table('Individual duty statistics',['Member','Call level','Unit','Total','24-hour','Regular','Hours','Weekend','Holiday','Ordinary','Extra','Available days','Unknown timing',...types.map(t=>t.label)],people.map(p=>[...fields.map(k=>k==='hours'?Number(p.hours.toFixed(1)):p[k] as string|number|null),...types.map(t=>p.duty_type_counts[t.key]??0)]))}
      <h4>Complete duty register</h4>${table('Complete duty register',['Date','Member','Unit','Call level','Duty call level','Duty','Starts','Ends','Hours','Category','Status'],entries.map(e=>[e.date,e.person??'Unassigned',e.unit??'Unspecified',e.call_level??'Unspecified',e.duty_call_level,e.duty_label,e.starts_at,e.ends_at,e.hours,e.category,e.status]))}
      <details><summary>Report source and counting rules</summary><p>Source fingerprint: <code>${esc(data.data_fingerprint)}</code>. Active saved assignments are counted once by assignment ID; extra ledger records classify those same assignments. Unassigned slots never add to person totals. Historical Analysis tabs retain their labelled 24-hour categories. Download reports again after edits to obtain the current saved figures.</p></details>`;
  }
  async function load(){
    if(stopped||!root.isConnected)return;
    const ticket=++sequence;controller?.abort();controller=new AbortController();
    q('[data-stats-status]').textContent=data?'Refreshing saved duties; displayed figures are awaiting confirmation...':'Loading saved duties...';
    try{
      const next=await getMonthlyDutyStatistics(month,controller.signal);
      if(stopped||ticket!==sequence||!root.isConnected)return;
      data=next;
      optionList('[data-stats-unit]',[...new Set([...data.people.map(p=>p.unit),...data.register.map(e=>e.unit)].filter((v):v is string=>!!v))].sort().map(key=>({key,label:key})),'All units');
      optionList('[data-stats-level]',[...new Set(data.people.map(p=>p.call_level))].sort().map(key=>({key,label:key})),'All call levels');
      optionList('[data-stats-duty]',data.by_duty_type,'All duty types');
      q('[data-stats-filters]').hidden=false;render();
      q('[data-stats-status]').textContent=`Saved figures checked at ${new Date().toLocaleTimeString()}. Refreshes after changes, on return, and every minute while visible.`;
    }catch(error){if(ticket!==sequence||stopped)return;q('[data-stats-status]').textContent=`${data?'Previously loaded figures may be outdated. ':''}${error instanceof Error?error.message:'Statistics unavailable.'} Use Refresh to retry.`}
  }
  const changed=(event:Event)=>{
    const target=event.target as HTMLElement;
    if(target.matches('[data-stats-month]')){const next=(target as HTMLInputElement).value;if(!/^\d{4}-\d{2}$/.test(next))return;month=next;monthChanged(month);data=null;q('[data-stats-results]').innerHTML='';q<HTMLInputElement>('[data-stats-from]').value='';q<HTMLInputElement>('[data-stats-until]').value='';q('[data-stats-downloads]').innerHTML=auditReportLinks(month);void load()}
    else if(target.closest('[data-stats-filters]'))render();
  };
  root.addEventListener('change',changed);root.addEventListener('input',event=>{if((event.target as HTMLElement).matches('[data-stats-search]'))render()});
  root.addEventListener('click',event=>{const target=event.target as HTMLElement;if(target.closest('[data-stats-refresh]'))void load();if(target.closest('[data-stats-reset]')){root.querySelectorAll<HTMLInputElement|HTMLSelectElement>('[data-stats-filters] input,[data-stats-filters] select').forEach(e=>e.value='');render()}});
  const removeSync=onDataChange(()=>{void load()});
  const returned=()=>{if(document.visibilityState==='visible')void load()};
  window.addEventListener('focus',returned);document.addEventListener('visibilitychange',returned);
  const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void load()},60000);
  const observer=new MutationObserver(()=>{if(!root.isConnected)dispose()});observer.observe(document.body,{childList:true,subtree:true});
  function dispose(){if(stopped)return;stopped=true;controller?.abort();clearInterval(timer);removeSync();observer.disconnect();window.removeEventListener('focus',returned);document.removeEventListener('visibilitychange',returned)}
  void load();return dispose;
}
