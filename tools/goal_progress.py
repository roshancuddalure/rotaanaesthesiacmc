"""Native goal dashboard with a separate, interruption-aware active-time ledger."""
import argparse
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path


def advance(clock, now, paused=False, finished=False, gap_limit=8):
    """Count observed active intervals; exclude host stalls and explicit pauses."""
    result = dict(clock)
    gap = max(0, now - result['last_monotonic'])
    excluded = paused or result.get('paused', False) or finished or gap > gap_limit
    if not excluded:
        result['elapsed_active_seconds'] += gap
    elif gap > gap_limit and not paused and not finished:
        result['detected_gap_seconds'] = result.get('detected_gap_seconds', 0) + gap
    result.update(last_monotonic=now, paused=paused, finished=finished)
    return result


def atomic_json(path, data):
    temporary = path.with_suffix(path.suffix + '.tmp')
    temporary.write_text(json.dumps(data, indent=2), encoding='utf-8')
    temporary.replace(path)


def main():
    import tkinter as tk
    parser = argparse.ArgumentParser()
    parser.add_argument('--state', required=True)
    args = parser.parse_args()
    state_path = Path(args.state).resolve()
    clock_path = state_path.with_suffix('.clock.json')
    health_path = state_path.with_suffix('.health.json')
    data = json.loads(state_path.read_text(encoding='utf-8-sig'))
    now = time.monotonic()
    if clock_path.exists():
        clock = json.loads(clock_path.read_text())
    else:
        # Include work before the first dashboard launch; startup is not a pause.
        clock = {'elapsed_active_seconds': data.get('elapsed_active_seconds', 0)
                 + max(0, now - data.get('last_monotonic', now)),
                 'last_monotonic': now, 'paused': False, 'detected_gap_seconds': 0}
    root = tk.Tk()
    root.title(data.get('title', 'Goal progress'))
    root.geometry('1100x760')
    root.minsize(900, 700)
    bg, ink = '#f3f7ff', '#19324d'
    colors = ['#087f8c', '#365bd6', '#9a45bf', '#d77b12', '#d24879']
    root.configure(bg=bg)
    root.lift()
    root.attributes('-topmost', True)
    root.after(1500, lambda: root.attributes('-topmost', False))
    tk.Label(root, text=data.get('title', 'Goal progress').upper(), bg=bg, fg=ink,
             font=('Segoe UI', 24, 'bold')).pack(anchor='w', padx=28, pady=(20, 5))
    timer = tk.Label(root, bg=bg, fg=colors[0], font=('Consolas', 30, 'bold'))
    timer.pack(anchor='w', padx=28)
    controls = tk.Frame(root, bg=bg)
    controls.pack(anchor='w', padx=28)
    manual_pause = [clock.get('paused', False)]
    def toggle():
        manual_pause[0] = not manual_pause[0]
    tk.Button(controls, text='Pause / resume active timer', command=toggle,
              bg='#dcecfb', fg=ink, relief='flat', padx=14, pady=8).pack(side='left')
    phase = tk.Label(root, bg=bg, fg=ink, font=('Segoe UI', 12), wraplength=1020, justify='left')
    phase.pack(anchor='w', padx=28, pady=12)
    cards = tk.Canvas(root, bg='white', highlightthickness=0, height=80)
    cards.pack(fill='x', padx=28, pady=5)
    board = tk.Canvas(root, bg='white', highlightthickness=0, height=195)
    board.pack(fill='x', padx=28, pady=8)
    chart = tk.Canvas(root, bg='white', highlightthickness=0, height=80)
    chart.pack(fill='x', padx=28, pady=3)
    events = tk.Text(root, bg='white', fg=ink, relief='flat', font=('Segoe UI', 10),
                     height=4, padx=16, pady=8, wrap='word')
    note = tk.Label(root, bg=bg, fg='#526982', font=('Segoe UI', 10), wraplength=1030,
                    text='Active-time budget, not a completion promise. Pause during known interruptions. '
                         'Host stalls over 8 seconds are excluded; unreported agent interruptions cannot be inferred.')
    note.pack(anchor='w', padx=28, pady=(2, 14))
    events.pack(fill='both', expand=True, padx=28, pady=5)

    def refresh():
        nonlocal clock
        try:
            data = json.loads(state_path.read_text(encoding='utf-8-sig'))
            expired = clock['elapsed_active_seconds'] >= data.get('budget_seconds', 1800)
            finished = data.get('status') in ('complete', 'stopped', 'budget_expired') or expired
            paused = manual_pause[0] or data.get('manual_pause', False)
            clock = advance(clock, time.monotonic(), paused, finished,
                            data.get('auto_pause_gap_seconds', 8))
            remaining = max(0, int(data.get('budget_seconds', 1800) - clock['elapsed_active_seconds']))
            label = 'TIME UP' if expired and data.get('status') != 'complete' else ('FINISHED' if finished else ('PAUSED' if paused else 'ACTIVE'))
            timer.config(text=f'{remaining // 60:02d}:{remaining % 60:02d}  {label}')
            phase.config(text=data.get('phase', ''))
            cards.delete('all')
            width = max(cards.winfo_width(), 900)
            metrics = list(data.get('metrics', {}).items())
            for index, (name, value) in enumerate(metrics):
                x = 16 + index * width / max(1, len(metrics))
                color = colors[index % len(colors)]
                cards.create_text(x, 22, text=name.upper(), fill=color, anchor='nw', font=('Segoe UI', 10, 'bold'))
                cards.create_text(x, 48, text=str(value), fill=ink, anchor='nw', font=('Segoe UI', 24, 'bold'))
            board.delete('all')
            tasks = data.get('tasks', [])
            for index, task in enumerate(tasks):
                y = 12 + index * 35
                color = colors[index % len(colors)]
                done = task.get('status', '').lower().startswith(('verified', 'done', 'complete'))
                board.create_oval(18, y, 39, y+21, fill=color, outline='')
                board.create_text(52, y+10, text=task.get('name', ''), anchor='w', fill=ink, font=('Segoe UI', 12, 'bold'))
                board.create_text(width-40, y+10, text=task.get('status', ''), anchor='e', fill=color, font=('Segoe UI', 11, 'bold'))
                board.create_rectangle(52, y+28, width-40, y+32, fill='#e7eef8', outline='')
                if done:
                    board.create_rectangle(52, y+28, width-40, y+32, fill=color, outline='')
            chart.delete('all')
            series = data.get('comparison', {})
            chart.create_text(16, 10, text=series.get('title', 'Verified evidence, no estimated completion percentages'),
                              anchor='nw', fill=ink, font=('Segoe UI', 10, 'bold'))
            for index, (before, after) in enumerate(zip(series.get('before', []), series.get('after', []))):
                x = 24 + index * width / 5
                chart.create_text(x, 39, text=f'Call {index+1}: {before} → {after}', anchor='w', fill=colors[index], font=('Segoe UI', 10, 'bold'))
                chart.create_rectangle(x, 54, x + before*7, 60, fill='#f4b0c3', outline='')
                chart.create_rectangle(x, 64, x + after*7, 70, fill=colors[index], outline='')
            if data.get('series'):
                chart.delete('all')
                chart.create_text(16, 8, text=data.get('series_title', 'Measured evidence'),
                                  anchor='nw', fill=ink, font=('Segoe UI', 10, 'bold'))
                entries = data['series']
                maximum = max(1, *(float(entry['value']) for entry in entries))
                column = width / max(1, len(entries))
                for index, entry in enumerate(entries):
                    x = 18 + index * column
                    color = colors[index % len(colors)]
                    chart.create_text(x, 32, text=f"{entry['label']}: {entry['value']}", anchor='w', fill=color, font=('Segoe UI', 10, 'bold'))
                    chart.create_rectangle(x, 48, x+column-32, 59, fill='#e7eef8', outline='')
                    chart.create_rectangle(x, 48, x+(column-32)*float(entry['value'])/maximum, 59, fill=color, outline='')
            events.configure(state='normal')
            events.delete('1.0', 'end')
            events.insert('end', '\n'.join('• ' + str(e) for e in data.get('events', [])[-9:]))
            events.configure(state='disabled')
            atomic_json(clock_path, clock)
            atomic_json(health_path, {'pid': os.getpid(), 'updated_at': datetime.now(timezone.utc).isoformat(),
                                     'state': str(state_path), 'remaining_seconds': remaining, 'status': label})
        except (OSError, ValueError, KeyError) as exc:
            phase.config(text=f'Waiting for readable progress data: {type(exc).__name__}')
        root.after(1000, refresh)
    refresh()
    root.mainloop()


if __name__ == '__main__':
    main()
