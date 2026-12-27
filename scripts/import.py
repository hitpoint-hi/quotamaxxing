"""Extract public credits from the local research notes. Never ship raw notes."""
from pathlib import Path
import re
import json

sections = re.split(r"^### (\d+\.\d+) ", Path("docs/source-catalog.md").read_text(), flags=re.M)
credits = {}
for ref, section in zip(sections[1::2], sections[2::2]):
    if ref.startswith('9.'):
        break
    lines = section.splitlines()
    urls = re.findall(r"https://x.com/\w+/status/\d+", section)
    date = re.search(r"2026-12-\d\d", section)[0]
    stats = lines[2].split(date)[1].strip(' |').replace('*','') if date in lines[2] else ''
    quotes = re.findall(r'(?:^  > (?:Follow-up nudge: )?|^- \*\*(?:Key Guardrail in Prompt|Core Loop|Final 5-Second Gate):\*\* )\*"(.*)"\*$', section, re.M)
    if ref == '8.5':
        quotes.extend(re.findall(r'\*"(which ones.*?)"\*', section))
    if ref == '8.6':
        quotes.extend(re.findall(r'`"(Find the 3.*?)"`', section))
    if ref == '7.3':
        quotes.extend(re.findall(r'\*"(how else.*?)"\*', section))
    metrics = [stats]
    if ref in ['7.4','8.1','6.8']:
        metrics = [s.replace(date+', ', '') for s in re.findall(r'\(\*(.*?)\*\)', lines[1])]
    if ref == '6.2':
        metrics = [metric.split(': ')[1] for metric in stats.split(' | ')]
    if ref == '1.1':
        metrics = stats.replace('Sub-post: ','').rstrip(')').split(' (Thread root: ')
    if ref == '6.1':
        metrics.append(re.search(r'\*(17.7K.*?)\*',lines[1])[1])
    if ref == '3.3':
        metrics.append('82.9K likes (workflow thread)')
    credits[ref] = dict(posts=[dict(url=url,author='@'+url.split('/')[3],date=date if i<len(metrics) else None,
                                  engagement=metrics[i] if i<len(metrics) else None)
                             for i,url in enumerate(urls)], excerpts=quotes)
assert len(credits) == 48
for path in Path("playbooks").glob("*.json"):
    entry = json.loads(path.read_text())
    if entry["origin"] != "X adaptation":
        continue
    for key in ("posts", "excerpts"):
        entry[key] = [item for ref in entry["refs"] for item in credits[ref][key]]
    entry["sourceUrl"] = entry["posts"][0]["url"]
    entry["authorHandle"] = entry["posts"][0]["author"]
    path.write_text(json.dumps(entry, indent=2, ensure_ascii=False) + "\n")
