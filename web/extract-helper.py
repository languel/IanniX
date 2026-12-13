"""Regenerate the browser's offline reference from the IanniX Association Qt sources."""
import json
import re
from pathlib import Path
from xml.etree import ElementTree

web = Path(__file__).resolve().parent
root = web.parent
topics = {}
for path in sorted(root.glob('*/*.ui')):
    for item in ElementTree.parse(path).findall('.//property[@name="statusTip"]/string'):
        title, sep, body = (item.text or '').partition('|')
        if not sep:
            title, body = 'Performance preview', title
        text = body.replace(r'\n', '\n').strip()
        parts = topics.setdefault(title, [])
        if text and text not in parts:
            parts.append(text)

# UiHelp supplements the command definitions with inspector widget tooltips.
widgets = ElementTree.parse(root / 'gui/uiinspector.ui')
tips = {}
for name, constant in re.findall(r'^\s*Help::syncHelpWith\(ui->(\w+),\s*(COMMAND_\w+)\);',
                                 (root / 'gui/uiinspector.cpp').read_text(), re.M):
    tooltip = widgets.findtext(f'.//*[@name="{name}"]/property[@name="toolTip"]/string')
    if tooltip:
        tips.setdefault(constant, []).append(tooltip.strip())

defines = dict(re.findall(r'#define\s+(COMMAND_\w+)\s+"([^"]+)"', (root / 'iannix_cmd.h').read_text()))
source = (root / 'iannixapp.cpp').read_text()
categories = dict(re.findall(r'Help::categories\["(\w+)"\].category = tr\("([^"]+)"\)', source))
groups = {'Desktop guide': [[name, '\n\n'.join(parts)] for name, parts in sorted(topics.items())]}
for category, args in re.findall(r'^\s*Help::categories\["(\w+)"\].infos << HelpInfo\((.*)\);', source, re.M):
    fields = [json.loads(value) for value in re.findall(r'"(?:[^"\\]|\\.)*"', args)]
    if category == 'commands':
        symbol = args.split(',')[0].strip()
        title, description, syntax = fields
        description = '\n'.join(dict.fromkeys(filter(None, [description, *tips.get(symbol, [])])))
        fields = [defines[symbol], description, syntax, title]
    groups.setdefault(categories[category], []).append(fields)

(web / 'desktop-help.json').write_text(json.dumps(groups, ensure_ascii=False, indent=2) + '\n')
