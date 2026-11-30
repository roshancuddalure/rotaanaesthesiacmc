(() => {
'use strict';
const source=document.getElementById('person-duty-data');
if(!source)return;
const data=JSON.parse(source.textContent), people=new Map(data.people.map(p=>[p.person_id,p]));
const dialog=document.createElement('dialog');dialog.className='person-duty-dialog';dialog.setAttribute('aria-labelledby','person-duty-title');
dialog.innerHTML='<header><h2 id="person-duty-title"></h2><button type="button" data-close aria-label="Close individual duty statistics">Close</button></header><p data-context></p><div class="person-duty-metrics" data-metrics></div><p data-ranking></p><p data-tally></p><label>Search this person\'s duties <input type="search" data-search placeholder="Date, duty, unit or status"></label><label>Duty selection <select data-kind><option value="all">All duties</option><option value="weekend">Weekend duties</option><option value="24">24-hour duties</option><option value="regular">Regular duties</option><option value="extra">Extra duties</option><option value="holiday">Holiday duties</option></select></label><div class="person-duty-scroll"><table><caption>Assigned duties for this person and report month</caption><thead><tr><th>Date</th><th>Duty</th><th>Unit</th><th>Starts</th><th>Ends</th><th>Hours</th><th>Weekend</th><th>Category</th><th>Status</th></tr></thead><tbody></tbody></table></div><nav aria-label="Individual duty pages"><button type="button" data-prev>Previous</button><span data-page role="status"></span><button type="button" data-next>Next</button><label>Rows per page <select data-size><option>10</option><option>20</option><option>50</option><option>100</option></select></label></nav><p>Ranking compares total duties with people of the same call level in this report month. Ties share rank; rank 1 has the most duties. Availability and duty hours give context; ranking is not a performance assessment.</p>';
document.body.append(dialog);
let current=null, rows=[],page=0,opener=null;
const find=s=>dialog.querySelector(s), text=(s,v)=>{find(s).textContent=v};
function render(){
 const query=find('[data-search]').value.trim().toLocaleLowerCase(),kind=find('[data-kind]').value;
 const matches=rows.filter(r=>(!query||[r.date,r.duty_label,r.unit,r.starts_at,r.ends_at,r.category,r.status].join(' ').toLocaleLowerCase().includes(query))&&(kind==='all'||kind==='weekend'&&r.weekend||kind==='24'&&r.is_24hr||kind==='regular'&&!r.is_24hr||kind==='extra'&&r.category==='Extra'||kind==='holiday'&&r.holiday));
 const size=Number(find('[data-size]').value),pages=Math.max(1,Math.ceil(matches.length/size));page=Math.max(0,Math.min(page,pages-1));
 const body=find('tbody');body.replaceChildren();
 for(const r of matches.slice(page*size,(page+1)*size)){
  const tr=document.createElement('tr');for(const value of[r.date,r.duty_label,r.unit,r.starts_at,r.ends_at,r.hours,r.weekend?'Yes':'No',r.category,r.status]){const td=document.createElement('td');td.textContent=value===null||value===undefined?'Unavailable':String(value).replace('T',' ');tr.append(td)}body.append(tr);
 }
 if(!matches.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=9;td.textContent='No matching duties.';tr.append(td);body.append(tr)}
 text('[data-page]',`${matches.length? page*size+1:0}-${Math.min((page+1)*size,matches.length)} of ${matches.length} duties | Page ${page+1} of ${pages}`);
 find('[data-prev]').disabled=page===0;find('[data-next]').disabled=page>=pages-1;
}
function open(button){
 const p=people.get(button.dataset.reportPerson);if(!p)return;
 current=p;opener=button;page=0;rows=data.register.filter(r=>r.person_id===p.person_id&&r.assignment_id);
 text('#person-duty-title',p.name);text('[data-context]',`${data.month} | ${data.period_status} | ${p.call_level} | ${p.unit||'No posting unit recorded'} | ${data.allocation_mode==='availability'?'Availability-based fairness':'Equal duty counts'}`);
 find('[data-search]').value='';find('[data-kind]').value='all';
 const metrics=[['Total duties',p.total],['Weekend duties',p.weekend],['24-hour duties',p.hours24],['Regular duties',p.regular],['Known hours',p.hours],['Holiday duties',p.holidays],['Ordinary duties',p.ordinary],['Extra duties',p.extra],['Available days',p.available_days??'Unavailable'],['Unknown timings',p.unknown_hours_duties??0]];
 const container=find('[data-metrics]');container.replaceChildren();for(const[label,value]of metrics){const box=document.createElement('div'),title=document.createElement('span'),number=document.createElement('strong');title.textContent=label;number.textContent=value;box.append(title,number);container.append(box)}
 const peers=data.people.filter(other=>other.call_level===p.call_level),rank=1+peers.filter(other=>other.total>p.total).length,ties=peers.filter(other=>other.total===p.total).length;
 text('[data-ranking]',`Duty-count rank ${rank} of ${peers.length} in ${p.call_level}${ties>1?` (shared by ${ties} people)`:''}. Call-level range ${Math.min(...peers.map(x=>x.total))}-${Math.max(...peers.map(x=>x.total))}; mean ${(peers.reduce((n,x)=>n+x.total,0)/peers.length).toFixed(1)} duties.`);
 const otherRanks=[['weekend','Weekend'],['hours24','24-hour duty'],['hours','Known-hours']].map(([key,label])=>`${label} rank ${1+peers.filter(other=>other[key]>p[key]).length} of ${peers.length}`).join('; ');find('[data-ranking]').append(document.createTextNode(' '+otherRanks+'.'));
 const typeText=data.by_duty_type.filter(t=>p.duty_type_counts[t.key]).map(t=>`${t.label}: ${p.duty_type_counts[t.key]}`).join('; ');
 const agrees=rows.length===p.total&&rows.filter(r=>r.weekend).length===p.weekend&&rows.filter(r=>r.is_24hr).length===p.hours24&&Math.abs(rows.reduce((n,r)=>n+(r.hours??0),0)-p.hours)<0.11;
 text('[data-tally]',`${agrees?'Totals reconciled with saved assignments for this person.':'Totals need review: assignment register and summary differ.'} Duty breakdown: ${typeText||'No assigned duties'}. Weekend and holiday counts may overlap. This downloaded report is a snapshot.`);
 render();dialog.showModal();find('[data-search]').focus();
}
document.addEventListener('click',event=>{const button=event.target.closest('[data-report-person]');if(button)open(button)});
dialog.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();dialog.close()}},true);
find('[data-close]').addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>opener?.focus());
find('[data-search]').addEventListener('input',()=>{page=0;render()});for(const s of ['[data-kind]','[data-size]'])find(s).addEventListener('change',()=>{page=0;render()});
find('[data-prev]').addEventListener('click',()=>{page--;render()});find('[data-next]').addEventListener('click',()=>{page++;render()});
})();
