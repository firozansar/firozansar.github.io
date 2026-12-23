#!/usr/bin/env python3
"""Sync latest essays from firozansar.com RSS/Atom feed into _data/personal_posts.json.

Stores only teaser metadata (title, two-sentence hook, URL, date, tags) so the
GitHub Pages site drives readers to the full essay on firozansar.com instead of
duplicating content.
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

DEFAULT_FEED_URLS = [
    "https://firozansar.com/rss.xml",
    "https://firozansar.com/feed.xml",
    "https://firozansar.com/atom.xml",
]
DEFAULT_OUTPUT = Path(__file__).resolve().parent.parent / "_data" / "personal_posts.json"
DEFAULT_MAX_POSTS = 10

ATOM_NS = "{http://www.w3.org/2005/Atom}"
CONTENT_NS = "{http://purl.org/rss/1.0/modules/content/}"


class PlainTextExtractor(HTMLParser):
    """Strip HTML tags and keep clean plain text."""

    SKIP_TAGS = {"script", "style", "figure", "figcaption", "pre", "code"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.skip_stack: list[str] = []
        self.parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if self.skip_stack:
            if tag == self.skip_stack[-1]:
                self.skip_stack.append(tag)
            return
        if tag in self.SKIP_TAGS:
            self.skip_stack.append(tag)
            return
        if tag in {"p", "br", "div", "li", "h1", "h2", "h3", "h4"}:
            self.parts.append(" ")

    def handle_endtag(self, tag: str) -> None:
        if self.skip_stack:
            if tag == self.skip_stack[-1]:
                self.skip_stack.pop()
            return
        if tag in {"p", "div", "li", "h1", "h2", "h3", "h4"}:
            self.parts.append(" ")

    def handle_data(self, data: str) -> None:
        if not self.skip_stack:
            self.parts.append(data)


def normalize_whitespace(text: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def strip_html(raw_html: str) -> str:
    if not raw_html:
        return ""
    parser = PlainTextExtractor()
    parser.feed(raw_html)
    parser.close()
    return normalize_whitespace("".join(parser.parts))


def extract_two_sentence_hook(raw_html: str, max_words: int = 38) -> str:
    text = strip_html(raw_html)
    if not text:
        return ""
    sentences = re.split(r"(?<=[.!?])\s+", text)
    hook = " ".join(s.strip() for s in sentences[:2] if s.strip())
    words = hook.split()
    if len(words) > max_words:
        return " ".join(words[:max_words]).rstrip(".,;:-") + "…"
    return hook


def parse_date(raw_date: str) -> str:
    raw = raw_date.strip()
    if not raw:
        return ""
    # Try RFC 2822 (RSS)
    try:
        dt = email.utils.parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        else:
            dt = dt.astimezone(timezone.utc)
        return dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    except Exception:
        pass
    # Try ISO 8601 (Atom)
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        else:
            dt = dt.astimezone(timezone.utc)
        return dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    except Exception:
        return ""


def clean_url(url: str) -> str:
    parsed = urllib.parse.urlsplit(url.strip())
    return urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, parsed.path, "", ""))


def parse_rss_items(root: ET.Element) -> list[dict]:
    posts: list[dict] = []
    for item in root.findall(".//item"):
        title = normalize_whitespace(item.findtext("title") or "")
        link = clean_url(item.findtext("link") or "")
        raw_date = item.findtext("pubDate") or ""
        description = item.findtext("description") or item.findtext(f"{CONTENT_NS}encoded") or ""
        if not title or not link:
            continue

        iso_date = parse_date(raw_date)
        hook = extract_two_sentence_hook(description)
        tags: list[str] = []
        seen: set[str] = set()
        for cat in item.findall("category"):
            tag = normalize_whitespace(cat.text or "")
            if tag and tag.lower() not in seen:
                seen.add(tag.lower())
                tags.append(tag)

        posts.append(
            {
                "id": link,
                "title": title,
                "url": link,
                "date": iso_date,
                "hook": hook,
                "tags": tags,
            }
        )
    return posts


def parse_atom_entries(root: ET.Element) -> list[dict]:
    posts: list[dict] = []
    for entry in root.findall(f".//{ATOM_NS}entry"):
        title = normalize_whitespace(entry.findtext(f"{ATOM_NS}title") or "")
        link = ""
        for link_el in entry.findall(f"{ATOM_NS}link"):
            rel = (link_el.attrib.get("rel") or "alternate").lower()
            href = (link_el.attrib.get("href") or "").strip()
            if href and rel == "alternate":
                link = clean_url(href)
                break
            if href and not link:
                link = clean_url(href)

        raw_date = (
            entry.findtext(f"{ATOM_NS}published")
            or entry.findtext(f"{ATOM_NS}updated")
            or ""
        )
        summary = (
            entry.findtext(f"{ATOM_NS}summary")
            or entry.findtext(f"{ATOM_NS}content")
            or ""
        )
        if not title or not link:
            continue

        iso_date = parse_date(raw_date)
        hook = extract_two_sentence_hook(summary)
        tags: list[str] = []
        seen: set[str] = set()
        for cat in entry.findall(f"{ATOM_NS}category"):
            term = normalize_whitespace(cat.attrib.get("label") or cat.attrib.get("term") or "")
            if term and term.lower() not in seen:
                seen.add(term.lower())
                tags.append(term)

        posts.append(
            {
                "id": link,
                "title": title,
                "url": link,
                "date": iso_date,
                "hook": hook,
                "tags": tags,
            }
        )
    return posts


def parse_feed(xml_bytes: bytes) -> list[dict]:
    root = ET.fromstring(xml_bytes)
    tag = root.tag.lower()
    if tag.endswith("feed"):
        return parse_atom_entries(root)
    return parse_rss_items(root)


def fetch_first_available(urls: list[str]) -> tuple[bytes, str]:
    last_error: Exception | None = None
    for url in urls:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (compatible; firozansari-info-sync/1.0)",
                "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                return resp.read(), url
        except Exception as exc:
            last_error = exc
            print(f"Could not fetch {url}: {exc}", file=sys.stderr)
    raise RuntimeError(f"All feed URLs failed. Last error: {last_error}")


def sort_and_limit(posts: list[dict], max_posts: int) -> list[dict]:
    by_url: dict[str, dict] = {}
    for post in posts:
        key = clean_url(post.get("url", ""))
        if key:
            by_url[key] = post

    def sort_key(item: dict) -> datetime:
        raw = item.get("date") or ""
        try:
            return datetime.fromisoformat(raw.replace("Z", "+00:00"))
        except Exception:
            return datetime.min.replace(tzinfo=timezone.utc)

    ordered = sorted(by_url.values(), key=sort_key, reverse=True)
    return ordered[:max_posts]


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync firozansar.com RSS/Atom feed to Jekyll data.")
    parser.add_argument("--feed-url", action="append", dest="feed_urls", help="RSS/Atom feed URL (repeatable)")
    parser.add_argument("--feed-file", type=Path, help="Read RSS/Atom XML from a local file instead of fetching")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="Output JSON data path")
    parser.add_argument("--max-posts", type=int, default=DEFAULT_MAX_POSTS, help="Maximum number of posts to keep")
    args = parser.parse_args()

    if args.feed_file:
        xml_bytes = args.feed_file.read_bytes()
        source_label = str(args.feed_file)
    else:
        urls = args.feed_urls if args.feed_urls else DEFAULT_FEED_URLS
        xml_bytes, source_label = fetch_first_available(urls)

    incoming = parse_feed(xml_bytes)
    existing: list[dict] = []
    if args.output.exists():
        try:
            loaded = json.loads(args.output.read_text(encoding="utf-8"))
            if isinstance(loaded, list):
                existing = loaded
        except json.JSONDecodeError as exc:
            print(f"Warning: could not parse existing {args.output}: {exc}", file=sys.stderr)

    merged = sort_and_limit(existing + incoming, args.max_posts)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    rendered = json.dumps(merged, indent=2, ensure_ascii=False) + "\n"

    previous = args.output.read_text(encoding="utf-8") if args.output.exists() else ""
    if rendered != previous:
        args.output.write_text(rendered, encoding="utf-8")
        print(f"Updated {args.output} from {source_label} ({len(merged)} essays).")
    else:
        print(f"No changes in {args.output} from {source_label} ({len(merged)} essays).")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
