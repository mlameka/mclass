#!/usr/bin/env python3
"""Fetch MCLASS news feeds server-side for static GitHub Pages delivery."""
import json
import os
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta

FEEDS = {
    "uganda": ["Uganda news politics business education health society", "Uganda latest news today"],
    "world": ["international world news politics business science technology", "world latest news today"],
    "cars": ["(cars OR automotive OR vehicle launches OR electric vehicles OR car reviews OR motor industry)", "car news vehicle launches automotive industry"],
    "phones": ["(smartphones OR mobile phones OR Android phones OR iPhone OR phone launches OR consumer gadgets)", "smartphone mobile phone technology news"],
    "fashion": ["(fashion trends OR clothing OR footwear OR designers OR apparel collections OR style)", "fashion clothing style trends news"],
    "home": ["(building materials OR cement OR steel OR roofing OR tiles OR interior design OR home improvement OR construction products)", "construction building materials home design news"],
    "sports": ["(Uganda sports OR Uganda football OR Uganda athletics OR Uganda basketball OR international football OR international athletics OR rugby OR cricket)", "Uganda sports football international sports latest"],
    "premier": ["English Premier League fixtures matchday results table transfer news", "Premier League latest fixtures results match reports"],
    "laliga": ["LaLiga fixtures matchday results table transfer news", "Spanish LaLiga latest fixtures results match reports"],
    "bundesliga": ["Bundesliga fixtures matchday results table transfer news", "German Bundesliga latest fixtures results match reports"],
    "seriea": ["Serie A fixtures matchday results table transfer news", "Italian Serie A latest fixtures results match reports"],
    "ligue1": ["Ligue 1 fixtures matchday results table transfer news", "French Ligue 1 latest fixtures results match reports"],
    "champions": ["UEFA Champions League fixtures matchday results table", "Champions League latest fixtures results match reports"],
    "international": ["international football fixtures national teams World Cup qualifiers AFCON qualifiers", "international football latest national team fixtures results"],
    "transfers": ["(football transfers OR transfer rumours OR transfer window OR contract renewal OR player signing OR loan deal) Premier League LaLiga Bundesliga Serie A Ligue 1", "European football transfer news latest signings contract extensions"],
    "clubplans": ["(football club plans OR stadium plans OR club ownership OR manager appointment OR youth academy OR financial strategy OR club rebuild) Europe", "European football clubs future plans stadium academy ownership strategy"],
    "music": ["(Uganda music OR East Africa music OR Afrobeats OR amapiano OR hip hop OR new music releases OR concerts OR celebrity entertainment) 2026", "Uganda East Africa music entertainment concerts latest 2026"],
    "creators": ["(Ugandan creators OR African influencers OR TikTok trends OR YouTube creators OR podcasts OR viral internet culture OR creator economy) 2026", "African digital creators viral culture podcasts creator economy 2026"],
    "gaming": ["(mobile gaming OR esports OR EA Sports FC OR FIFA gaming OR PUBG Mobile OR gaming tournaments OR African gamers) 2026", "Africa mobile gaming esports tournaments gaming creators 2026"],
    "techai": ["(AI tools for students OR smartphones OR apps OR social media trends OR cybersecurity OR digital skills OR tech startups Africa) 2026", "Africa technology AI apps social media digital skills 2026"],
    "campus": ["(Uganda university students OR scholarships OR internships OR graduate jobs OR side hustles OR youth entrepreneurship OR personal finance young people) 2026", "Uganda youth jobs scholarships internships entrepreneurship campus 2026"],
    "style": ["(African streetwear OR Uganda fashion OR beauty trends OR sneakers OR hairstyles OR lifestyle trends young people) 2026", "Uganda East Africa fashion streetwear beauty lifestyle trends 2026"],
    "events": ["(Uganda youth events OR Kampala concerts OR festivals OR campus events OR African pop culture OR cultural festivals) 2026", "Uganda Kampala concerts festivals youth culture events 2026"],
}
NS = {"media": "http://search.yahoo.com/mrss/"}

def fetch(query):
    url = "https://news.google.com/rss/search?q=" + urllib.parse.quote(query) + "&hl=en-UG&gl=UG&ceid=UG:en"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; MCLASS-NewsBot/1.0)"})
    with urllib.request.urlopen(req, timeout=30) as response:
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

path = "news-feed.json"
previous = {}
if os.path.exists(path):
    try:
        with open(path, encoding="utf-8") as source:
            previous = json.load(source).get("feeds", {})
    except Exception:
        previous = {}

data = {"updatedAt": datetime.now(timezone.utc).isoformat(), "feeds": {}}
for key, queries in FEEDS.items():
    items = []
    errors = []
    for query in queries:
        try:
            items = fetch(query)
            if items:
                break
            errors.append("query returned no stories")
        except Exception as exc:
            errors.append(str(exc))
        time.sleep(1)
    cutoff = datetime.now(timezone.utc) - timedelta(days=14)
    def is_recent(item):
        try:
            published = datetime.strptime(item.get("pubDate", ""), "%a, %d %b %Y %H:%M:%S %Z").replace(tzinfo=timezone.utc)
            return published >= cutoff
        except (ValueError, TypeError):
            return False

    items = [item for item in items if is_recent(item)]
    if not items:
        items = [item for item in previous.get(key, []) if is_recent(item)]
        print(f"{key}: {len(items)} recent previously published stories retained; " + " | ".join(errors))
    else:
        print(f"{key}: fetched {len(items)} recent stories")
    data["feeds"][key] = items[:30]

with open(path, "w", encoding="utf-8") as output:
    json.dump(data, output, ensure_ascii=False, separators=(",", ":"))
print("Wrote news-feed.json")
