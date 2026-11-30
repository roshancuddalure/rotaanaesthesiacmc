"""Offline, identity-bound person drilldown for the downloaded HTML report."""
import json
from pathlib import Path
from html import escape


def person_button(person_id, name):
    if not person_id:
        return escape(str(name or ""))
    return '<button type="button" class="report-person" data-report-person="'+escape(str(person_id),quote=True)+'">'+escape(str(name or ""))+'</button>'


def dialog_assets(data):
    stats=data.get('individual_statistics') or {}
    if not stats.get('people'):
        return ''
    payload=json.dumps(stats,ensure_ascii=True,separators=(',',':')).replace('<','\\u003c').replace('>','\\u003e').replace('&','\\u0026')
    script=Path(__file__).with_suffix('.js').read_text(encoding='utf-8')
    return '<style>'+CSS+'</style><script type="application/json" id="person-duty-data">'+payload+'</script><script>'+script+'</script>'


CSS = """
main,.sheet,.tbl-wrap{min-width:0;max-width:100%;box-sizing:border-box}.sheet p,.sheet .mono{overflow-wrap:anywhere}
.report-person{font:inherit;font-weight:600;color:#254fa2;background:transparent;border:0;padding:2px 0;text-align:left;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.report-person:focus-visible{outline:3px solid #8b55ce;outline-offset:3px}
.person-duty-dialog{box-sizing:border-box;width:min(1100px,96vw);max-height:92vh;padding:24px;border:1px solid #c5d1e6;border-radius:16px;color:#19324d;background:#fff;overflow:auto;box-shadow:0 20px 80px #102b4f44}
.person-duty-dialog::backdrop{background:#182b4d99}.person-duty-dialog header{display:flex;align-items:center;justify-content:space-between;gap:16px}.person-duty-dialog h2{font-size:22px;margin:0}.person-duty-dialog p{line-height:1.6}
.person-duty-dialog button,.person-duty-dialog input,.person-duty-dialog select{font:inherit;min-height:40px;border:1px solid #899bb7;border-radius:8px;background:#f7faff;color:#19324d;padding:8px}
.person-duty-dialog label{display:inline-flex;flex-direction:column;gap:6px;margin:8px 16px 12px 0}.person-duty-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:16px 0}.person-duty-metrics>div{padding:12px;border-radius:10px;background:#eef5ff;border-top:4px solid #365bd6}.person-duty-metrics>div:nth-child(3n+2){background:#edf9f6;border-color:#087f8c}.person-duty-metrics>div:nth-child(3n){background:#faf0ff;border-color:#9a45bf}.person-duty-metrics strong{display:block;font-size:24px}.person-duty-scroll{max-width:100%;overflow:auto}.person-duty-dialog table{width:100%;border-collapse:collapse;font-size:13px}.person-duty-dialog th,.person-duty-dialog td{padding:10px;text-align:left;border-bottom:1px solid #dbe3ee;white-space:nowrap}.person-duty-dialog th{background:#edf3fb}.person-duty-dialog caption{text-align:left;font-weight:bold;padding:10px}.person-duty-dialog nav{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin:12px 0}.person-duty-dialog button:disabled{opacity:.45}
@media print{.person-duty-dialog{display:none!important}.report-person{color:inherit;text-decoration:none}}
"""
