#!/usr/bin/env python3
"""Keep Sacred Grace's RSS feed in sync with published pageImages in index.html.

This is deliberately conservative: new RSS items are added only for NEW page IDs.
Existing items keep their original GUID and publication timestamp when the
website's code or artwork is edited. An RSS campaign can therefore avoid sending
an email merely because the site was redeployed.
"""
from __future__ import annotations

from datetime import datetime, timezone
from email.utils import format_datetime
from html import escape
import json
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'index.html'
FEED = ROOT / 'rss.xml'
DOMAIN = 'https://sacredgracecoloring.github.io'
MAX_ITEMS = 50


def get_pages(source: str) -> list[dict[str, str]]:
    match = re.search(r'\bconst\s+pageImages\s*=\s*\{(?P<body>.*?)\}\s*;', source, re.S)
    if not match:
        raise ValueError('Could not find the pageImages map in index.html')
    pages = re.findall(r'(\d+)\s*:\s*[\"\']([^\"\']+)[\"\']', match.group('body'))
    if not pages:
        raise ValueError('No published coloring pages found')
    details = re.search(r'\bconst\s+pageDetails\s*=\s*(\{.*?\})\s*;', source, re.S)
    titles = json.loads(details.group(1)) if details else {}
    result = []
    for page_id, image in pages:
        safe_id = str(int(page_id))
        if not image.lower().endswith(('.png', '.jpg', '.jpeg', '.webp')):
            raise ValueError(f'Unexpected image filename for page {safe_id}')
        title = titles.get(safe_id, {}).get('name') or f'Bible Coloring Page {safe_id}'
        result.append({'id':safe_id, 'title':str(title), 'image':image})
    if len({p['id'] for p in result}) != len(result):
        raise ValueError('Duplicate page ID in pageImages')
    return result


def main() -> int:
    pages = get_pages(SOURCE.read_text(encoding='utf-8'))
    now = format_datetime(datetime.now(timezone.utc), usegmt=True)
    previous = {}
    if FEED.exists():
        try:
            document = ET.parse(FEED)
            for item in document.findall('./channel/item'):
                guid = item.findtext('guid', '')
                if guid.startswith('sacred-grace-coloring-page-'):
                    previous[guid] = (item.findtext('pubDate') or now)
        except ET.ParseError as err:
            raise ValueError(f'Existing RSS feed invalid; refusing to lose publication history: {err}') from err

    rss = ET.Element('rss', {'version':'2.0'})
    channel = ET.SubElement(rss, 'channel')
    for tag,value in [('title','Sacred Grace Bible Coloring Club — New Coloring Pages'),
                      ('link', DOMAIN + '/'),
                      ('description', 'New free biblical coloring pages from Sacred Grace. Emails are sent only when a new page is published.'),
                      ('language','en-us'),
                      ('lastBuildDate', previous.get('sacred-grace-coloring-page-'+pages[-1]['id'], now))]:
        ET.SubElement(channel, tag).text = value
    for page in reversed(pages[-MAX_ITEMS:]):
        guid='sacred-grace-coloring-page-'+page['id']
        item=ET.SubElement(channel,'item')
        page_link=DOMAIN + '/?page=' + quote(page['id'])
        image_link=DOMAIN + '/' + quote(page['image'], safe='/')
        ET.SubElement(item,'title').text = page['title'] + ' — Free Bible Coloring Page'
        ET.SubElement(item,'link').text = page_link
        ET.SubElement(item,'guid', {'isPermaLink':'false'}).text = guid
        # Retain pubDate for an old ID: an edit must not be announced as a new page.
        ET.SubElement(item,'pubDate').text = previous.get(guid, now)
        ET.SubElement(item,'description').text = (
            f'<p>A new Scripture-inspired coloring page is here: {escape(page["title"])}.</p>'
            f'<p><img src="{escape(image_link, quote=True)}" alt="{escape(page["title"], quote=True)}" /></p>'
            f'<p><a href="{escape(page_link, quote=True)}">Color or save this page for free</a>.</p>'
        )
    ET.indent(rss, space='  ')
    xml = ET.tostring(rss, encoding='utf-8', xml_declaration=True) + b'\n'
    if not FEED.exists() or xml != FEED.read_bytes():
        FEED.write_bytes(xml)
        print(f'Updated {FEED.name}: {len(pages)} published pages')
    else:
        print(f'{FEED.name} already up to date')
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (ValueError, OSError) as exc:
        sys.exit(f'RSS update failed: {exc}')
