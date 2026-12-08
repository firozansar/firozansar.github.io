# My personal website

Code repository for my personal website.

Have a look at the website [here](https://www.firozansari.info/).

## Managing Articles

Articles displayed on the home page are stored in `_data/medium_posts.json` and automatically synced from Medium via `.github/workflows/sync-medium.yml` and `scripts/sync_medium.py` (with a live RSS fallback in `static/js/main.js`).

- **Sync latest Medium articles locally:**
  ```bash
  python3 scripts/sync_medium.py
  ```
- **Import from a downloaded Medium RSS file:**
  ```bash
  python3 scripts/sync_medium.py --feed-file /path/to/medium-feed.xml
  ```
- **Full guide** (including downloading all historical posts via Medium's export archive, manual entries, and storing full local copies in `_posts/`): see [`docs/managing-articles.md`](docs/managing-articles.md).

## Local Development

```bash
bundle exec jekyll serve
```

Then visit `http://localhost:3000/`.


## License
MIT License

Copyright (c) 2026 Firoz Ansari

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
