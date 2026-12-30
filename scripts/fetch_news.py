#!/usr/bin/env python3
"""Fetch MCLASS news feeds server-side for static GitHub Pages delivery."""
import json
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

FEEDS = {
    "uganda": "Uganda news politics business education health society",
    "world": "international world news politics business science technology",
    "cars": "(cars OR automotive OR vehicle launches OR electric vehicles OR car reviews OR motor industry)",
    "phones": "(smartphones OR mobile phones OR Android phones OR iPhone OR phone launches OR consumer gadgets)",
    "fashion": "(fashion trends OR clothing OR footwear OR designers OR apparel collections OR style)",
    "home": "(building materials OR cement OR steel OR roofing OR tiles OR interior design OR home improvement OR construction products)",
    "sports": "(Uganda sports OR Uganda football OR Uganda athletics OR Uganda basketball OR international football OR international athletics OR rugby OR cricket)",
}
NS = {"media": "http://search.yahoo.com/mrss/"}

def fetch(key, query):
    url = "https://news.google.com/rss/search?q=" + urllib.parse.quote(query) + "&hl=en-UG&gl=UG&ceid=UG:en"
    req = urllib.request.Request(url, headers={"User-Agent": "MCLASS-NewsBot/1.0 (headline feed)"})
    with urllib.request.urlopen(req, timeout=25) as response:
        root = ET.fromstring(response.read())
    items = []
    for node in root.findall(".//item")[:30]:
        title = node.findtext("title", default="")
        link = node.findtext("link", default="")
        if not title or not link:
            continue
        source = node.find("source")
        enclosure = node.find("enclosure")
        media = node.find("media:content", NS)
        items.append({
            "title": title,
            "link": link,
            "description": node.findtext("description", default=""),
            "pubDate": node.findtext("pubDate", default=""),
            "author": source.text if source is not None and source.text else "NEWS SOURCE",
            "thumbnail": (media.get("url") if media is not None else "") or (enclosure.get("url") if enclosure is not None else ""),
        })
    return items

data = {"updatedAt": datetime.now(timezone.utc).isoformat(), "feeds": {}}
for key, query in FEEDS.items():
    try:
        data["feeds"][key] = fetch(key, query)
    except Exception as exc:
        print(f"{key}: {exc}")
        data["feeds"][key] = []
with open("news-feed.json", "w", encoding="utf-8") as output:
    json.dump(data, output, ensure_ascii=False, separators=(",", ":"))
print("Wrote news-feed.json")
