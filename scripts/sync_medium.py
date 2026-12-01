#!/usr/bin/env python3
"""Sync Medium RSS articles into _data/medium_posts.json.

Merges newly published articles from Medium's RSS feed with existing archived
articles so:
- All historical articles remain displayed (even beyond Medium's 10-post RSS cap).
- Newly published articles always appear at the top (sorted newest-first).
"""

from __future__ import annotations

import argparse
import email.utils
import html
import json
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

DEFAULT_FEED_URL = "https://medium.com/feed/@firozansar"
DEFAULT_OUTPUT = Path(__file__).resolve().parent.parent / "_data" / "medium_posts.json"

CONTENT_NS = "{http://purl.org/rss/1.0/modules/content/}"

TAG_OVERRIDES = {
    "ai": "AI",
    "ml": "ML",
    "llm": "LLM",
    "llms": "LLMs",
    "ios": "iOS",
    "kmp": "KMP",
    "api": "API",
    "apis": "APIs",
    "sdk": "SDK",
    "ui": "UI",
    "ux": "UX",
    "ci-cd": "CI/CD",
    "devops": "DevOps",
    "kotlin-multiplatform": "Kotlin Multiplatform",
    "jetpack-compose": "Jetpack Compose",
    "graphql": "GraphQL",
    "sql": "SQL",
    "nosql": "NoSQL",
}


class ExcerptExtractor(HTMLParser):
    """Extract clean plain-text paragraphs from Medium RSS HTML."""

    SKIP_TAGS = {"figure", "figcaption", "script", "style", "pre", "code"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.skip_stack: list[str] = []
        self.in_snippet = False
        self.snippet_parts: list[str] = []
        self.paragraphs: list[str] = []
        self.current_p: list[str] | None = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_map = dict(attrs)
        cls = (attr_map.get("class") or "").split()

        if self.skip_stack:
            if tag == self.skip_stack[-1]:
                self.skip_stack.append(tag)
            return

        if tag in self.SKIP_TAGS or "medium-feed-link" in cls or "medium-feed-image" in cls:
            self.skip_stack.append(tag)
            return

        if "medium-feed-snippet" in cls:
            self.in_snippet = True
            return

        if tag == "p":
            self.current_p = []

    def handle_endtag(self, tag: str) -> None:
        if self.skip_stack:
            if tag == self.skip_stack[-1]:
                self.skip_stack.pop()
            return

        if self.in_snippet and tag == "p":
            self.in_snippet = False
            return

        if tag == "p" and self.current_p is not None:
            text = normalize_whitespace("".join(self.current_p))
            if text:
                self.paragraphs.append(text)
            self.current_p = None

    def handle_data(self, data: str) -> None:
        if self.skip_stack:
            return
        if self.in_snippet:
            self.snippet_parts.append(data)
        elif self.current_p is not None:
            self.current_p.append(data)


def normalize_whitespace(text: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def truncate_words(text: str, max_words: int = 28) -> str:
    words = text.split()
    if len(words) <= max_words:
        return text
    return " ".join(words[:max_words]).rstrip(".,;:-") + "…"


def extract_excerpt(description_html: str, content_html: str, title: str) -> str:
    raw_html = description_html or content_html or ""
    if not raw_html:
        return ""

    parser = ExcerptExtractor()
    parser.feed(raw_html)
    parser.close()

    snippet = normalize_whitespace("".join(parser.snippet_parts))
    if snippet:
        return truncate_words(snippet, 30)

    normalized_title = normalize_whitespace(title).lower().rstrip("?.!")
    chosen: list[str] = []
    for para in parser.paragraphs:
        if para.lower().startswith("continue reading on medium"):
            continue
        # Skip leading paragraph if it just repeats the article title
        if not chosen and para.lower().rstrip("?.!") == normalized_title:
            continue
        chosen.append(para)
        if len(" ".join(chosen).split()) >= 28:
            break

    if not chosen and parser.paragraphs:
        chosen = [parser.paragraphs[0]]

    return truncate_words(" ".join(chosen), 28)


def clean_medium_url(url: str) -> str:
    parsed = urllib.parse.urlsplit(url.strip())
    return urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, parsed.path, "", ""))


def extract_post_id(guid: str, link: str) -> str:
    guid_match = re.search(r"/p/([a-f0-9]+)", guid or "")
    if guid_match:
        return guid_match.group(1)
    slug_match = re.search(r"-([a-f0-9]{8,})(?:$|\?)", link or "")
    if slug_match:
        return slug_match.group(1)
    return clean_medium_url(link)


def format_tag(raw_tag: str) -> str:
    cleaned = raw_tag.strip().lower()
    if not cleaned:
        return ""
    if cleaned in TAG_OVERRIDES:
        return TAG_OVERRIDES[cleaned]
    parts = [p for p in cleaned.replace("_", "-").split("-") if p]
    return " ".join(TAG_OVERRIDES.get(p, p.capitalize()) for p in parts)


def parse_pub_date(raw_date: str) -> str:
    dt = email.utils.parsedate_to_datetime(raw_date.strip())
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_feed(xml_bytes: bytes) -> list[dict]:
    root = ET.fromstring(xml_bytes)
    posts: list[dict] = []

    for item in root.findall(".//item"):
        title = normalize_whitespace(item.findtext("title") or "")
        raw_link = (item.findtext("link") or "").strip()
        guid = (item.findtext("guid") or "").strip()
        raw_date = (item.findtext("pubDate") or "").strip()
        description_html = item.findtext("description") or ""
        content_html = item.findtext(f"{CONTENT_NS}encoded") or ""

        if not title or not raw_link or not raw_date:
            continue

        clean_url = clean_medium_url(raw_link)
        post_id = extract_post_id(guid, clean_url)
        iso_date = parse_pub_date(raw_date)
        excerpt = extract_excerpt(description_html, content_html, title)

        seen_tags: set[str] = set()
        tags: list[str] = []
        for cat in item.findall("category"):
            formatted = format_tag(cat.text or "")
            if formatted and formatted.lower() not in seen_tags:
                seen_tags.add(formatted.lower())
                tags.append(formatted)

        posts.append(
            {
                "id": post_id,
                "title": title,
                "url": clean_url,
                "date": iso_date,
                "excerpt": excerpt,
                "tags": tags,
            }
        )

    return posts


def fetch_feed(url: str) -> bytes:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (compatible; firozansar-site-sync/1.0)",
            "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return resp.read()


def merge_posts(existing: list[dict], incoming: list[dict]) -> list[dict]:
    by_id: dict[str, dict] = {}
    for post in existing:
        key = str(post.get("id") or clean_medium_url(post.get("url", "")))
        if key:
            by_id[key] = post

    for post in incoming:
        key = str(post["id"])
        # Preserve an existing richer excerpt if incoming excerpt is empty
        if key in by_id and not post.get("excerpt") and by_id[key].get("excerpt"):
            post["excerpt"] = by_id[key]["excerpt"]
        by_id[key] = post

    def sort_key(item: dict) -> datetime:
        try:
            return datetime.fromisoformat(item["date"].replace("Z", "+00:00"))
        except Exception:
            return datetime.min.replace(tzinfo=timezone.utc)

    return sorted(by_id.values(), key=sort_key, reverse=True)


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync Medium RSS posts to Jekyll data.")
    parser.add_argument("--feed-url", default=DEFAULT_FEED_URL, help="Medium RSS feed URL")
    parser.add_argument("--feed-file", type=Path, help="Read RSS XML from a local file instead of fetching")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="Output JSON data path")
    args = parser.parse_args()

    xml_bytes = args.feed_file.read_bytes() if args.feed_file else fetch_feed(args.feed_url)
    incoming = parse_feed(xml_bytes)

    existing: list[dict] = []
    if args.output.exists():
        try:
            loaded = json.loads(args.output.read_text(encoding="utf-8"))
            if isinstance(loaded, list):
                existing = loaded
        except json.JSONDecodeError as exc:
            print(f"Warning: could not parse existing {args.output}: {exc}", file=sys.stderr)

    merged = merge_posts(existing, incoming)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    rendered = json.dumps(merged, indent=2, ensure_ascii=False) + "\n"

    previous = args.output.read_text(encoding="utf-8") if args.output.exists() else ""
    if rendered != previous:
        args.output.write_text(rendered, encoding="utf-8")
        print(f"Updated {args.output} ({len(merged)} articles).")
    else:
        print(f"No changes in {args.output} ({len(merged)} articles).")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
