import assert from 'node:assert/strict';
/** Stress the actual rendered Members list using cloned synthetic fixture rows.
 * No API writes or administrative action is executed.
 */
export async function probeMemberControls(page, report, zoom, view) {
  if (view === 'members' && zoom > 1) {
    assert(await page.locator('#member-card-list').isVisible(),'actual responsive record cards visible');
    assert(!await page.locator('.member-table').isVisible(),'wide member table replaced at narrow CSS viewport');
    const cards=await page.locator('#member-card-list > .member-card').count();
    assert(cards>0,'populated responsive records');
    assert.equal(cards,await page.locator('#member-table-body > tr').count(),'card layout retains same returned record population');
    report.member_card_cases??=[];
    report.member_card_cases.push({native_zoom:zoom,cards,checks:4,status:'passed'});
  }
  if (zoom !== 1 || view !== 'members') return;
  await page.waitForFunction(() => {
    const p = document.querySelector('#member-list');
    return p?.classList.contains('member-list-scroll') && parseFloat(p.style.getPropertyValue('--member-caption-height')) > 0;
  }, {}, {timeout:15000});
  const originalRows = await page.locator('#member-table-body tr').count();
  await page.locator('#member-table-body').evaluate(body => {
    const row = body.querySelector('tr');
    if (!row) throw Error('Synthetic Members fixture has no row');
    for (let i=0;i<80;i++) body.append(row.cloneNode(true));
  });
  await page.locator('#member-list').focus();
  await page.keyboard.press('PageDown');
  await page.waitForFunction(()=>document.querySelector('#member-list').scrollTop>0,{},{timeout:10000});
  const geometry=await page.locator('#member-list').evaluate(p=>{
    const b=p.getBoundingClientRect(),c=p.querySelector('.table-caption').getBoundingClientRect(),h=p.querySelector('thead th').getBoundingClientRect(),a=p.querySelector('[data-delete-selected]')?.getBoundingClientRect();
    return{panel_top:b.top,caption_top:c.top,caption_bottom:c.bottom,header_top:h.top,scroll:p.scrollTop,bulk_action:a?{top:a.top,bottom:a.bottom}:null};
  });
  assert(geometry.scroll>0,'actual list keyboard scrolls');
  assert(Math.abs(geometry.caption_top-geometry.panel_top)<=2,'actual bulk/count caption remains pinned');
  assert(geometry.header_top>=geometry.caption_bottom-1,'actual sortable header remains below caption');
  assert(geometry.bulk_action&&geometry.bulk_action.top>=geometry.caption_top&&geometry.bulk_action.bottom<=geometry.caption_bottom,'actual bulk action stays in visible caption');
  assert.equal(await page.locator('#working-month').inputValue(),'2026-05');
  report.member_controls_cases??=[];
  report.member_controls_cases.push({theme:await page.evaluate(()=>matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'),scope:'Actual built app;80 cloned synthetic rows are DOM stress only. No data-save/delete executed.',original_rows:originalRows,geometry,checks:5,status:'passed'});
}
