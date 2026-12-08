(function () {
  'use strict';

  // 0. Light / Dark theme toggle (respects system preference + remembers choice)
  const themeToggle = document.getElementById('themeToggle');
  const themeColorMeta = document.getElementById('themeColorMeta');

  const applyTheme = (theme, persist) => {
    document.documentElement.setAttribute('data-theme', theme);
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', theme === 'light' ? '#f8fafc' : '#070b14');
    }
    if (themeToggle) {
      const nextLabel = theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme';
      themeToggle.setAttribute('aria-label', nextLabel);
      themeToggle.setAttribute('title', nextLabel);
    }
    if (persist) {
      try { localStorage.setItem('theme', theme); } catch (e) {}
    }
  };

  const initialTheme = document.documentElement.getAttribute('data-theme') || 'dark';
  applyTheme(initialTheme, false);

  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      applyTheme(current === 'light' ? 'dark' : 'light', true);
    });
  }

  if (window.matchMedia) {
    const colorSchemeMq = window.matchMedia('(prefers-color-scheme: light)');
    const onSchemeChange = (e) => {
      let saved = null;
      try { saved = localStorage.getItem('theme'); } catch (err) {}
      if (saved !== 'light' && saved !== 'dark') {
        applyTheme(e.matches ? 'light' : 'dark', false);
      }
    };
    if (typeof colorSchemeMq.addEventListener === 'function') {
      colorSchemeMq.addEventListener('change', onSchemeChange);
    }
  }

  // 1. Scroll-reveal via IntersectionObserver (with fast-scroll safeguard)
  const revealEls = Array.from(document.querySelectorAll('.reveal'));
  if ('IntersectionObserver' in window && revealEls.length) {
    const revealElement = (el) => {
      el.classList.add('is-visible');
      observer.unobserve(el);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight) {
            revealElement(entry.target);
          }
        });
      },
      { threshold: 0.05, rootMargin: '0px 0px -24px 0px' }
    );
    revealEls.forEach((el) => observer.observe(el));

    // Ensure fast-scrolled or jumped-past elements always reveal
    let revealTick = false;
    window.addEventListener(
      'scroll',
      () => {
        if (revealTick) return;
        revealTick = true;
        window.requestAnimationFrame(() => {
          revealEls.forEach((el) => {
            if (!el.classList.contains('is-visible')) {
              const rect = el.getBoundingClientRect();
              if (rect.top < window.innerHeight - 20) {
                revealElement(el);
              }
            }
          });
          revealTick = false;
        });
      },
      { passive: true }
    );
  } else {
    revealEls.forEach((el) => el.classList.add('is-visible'));
  }

  // 2. Top scroll-progress bar
  const progressBar = document.getElementById('scrollProgress');
  if (progressBar) {
    let ticking = false;
    const updateProgress = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const pct = scrollable > 0 ? Math.min(100, Math.max(0, (window.scrollY / scrollable) * 100)) : 0;
      progressBar.style.width = pct + '%';
      ticking = false;
    };
    window.addEventListener(
      'scroll',
      () => {
        if (!ticking) {
          window.requestAnimationFrame(updateProgress);
          ticking = true;
        }
      },
      { passive: true }
    );
    updateProgress();
  }

  // 3. Smooth expandable panels (Bio & Timeline milestones)
  document.querySelectorAll('[data-expand-target]').forEach((trigger) => {
    trigger.addEventListener('click', () => {
      const targetId = trigger.getAttribute('data-expand-target');
      const panel = document.getElementById(targetId);
      if (!panel) return;
      const isOpen = panel.classList.toggle('is-open');
      trigger.setAttribute('aria-expanded', String(isOpen));
      panel.setAttribute('aria-hidden', String(!isOpen));
    });
  });

  // 4. App publisher filter tabs
  const appFilters = document.querySelectorAll('[data-app-filter]');
  const appGroups = document.querySelectorAll('[data-app-group]');
  appFilters.forEach((btn) => {
    btn.addEventListener('click', () => {
      const filter = btn.getAttribute('data-app-filter');
      appFilters.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      appGroups.forEach((group) => {
        const key = group.getAttribute('data-app-group');
        const show = filter === 'all' || key === filter;
        group.classList.toggle('is-hidden', !show);
        if (show) {
          group.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-visible'));
        }
      });
    });
  });

  // 5. Stories tabs (Blog / Travel Vlog)
  const storyTabs = document.querySelectorAll('[data-story-tab]');
  const storyGroups = document.querySelectorAll('[data-story-group]');
  storyTabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-story-tab');
      storyTabs.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
      storyGroups.forEach((group) => {
        const key = group.getAttribute('data-story-group');
        const show = tab === 'all' || key === tab;
        group.classList.toggle('is-hidden', !show);
        if (show) {
          group.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-visible'));
        }
      });
    });
  });

  // 6. Travel Vlog video lightbox modal
  const modal = document.getElementById('videoModal');
  const modalTitle = document.getElementById('videoModalTitle');
  const modalFrame = document.getElementById('videoModalFrame');
  let lastFocused = null;

  const openVideo = (videoId, title) => {
    if (!modal || !modalFrame || !modalTitle) return;
    lastFocused = document.activeElement;
    modalTitle.textContent = title || 'Travel Vlog';
    modalFrame.innerHTML =
      '<iframe src="https://www.youtube.com/embed/' +
      encodeURIComponent(videoId) +
      '?autoplay=1&rel=0" title="' +
      (title || 'YouTube video').replace(/"/g, '&quot;') +
      '" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>';
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    const closeBtn = modal.querySelector('.video-modal-close');
    if (closeBtn) closeBtn.focus();
  };

  const closeVideo = () => {
    if (!modal || !modalFrame || modal.hidden) return;
    modal.hidden = true;
    modalFrame.innerHTML = '';
    document.body.style.overflow = '';
    if (lastFocused && typeof lastFocused.focus === 'function') {
      lastFocused.focus();
    }
  };

  document.querySelectorAll('[data-video-id]').forEach((card) => {
    card.addEventListener('click', () => {
      openVideo(card.getAttribute('data-video-id'), card.getAttribute('data-video-title'));
    });
  });

  document.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', closeVideo);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeVideo();
  });

  // 7. Subtle cursor-follow spotlight on desktop cards
  const hasFinePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
  const attachSpotlight = (card) => {
    if (!hasFinePointer || !card || card.dataset.spotlightBound === '1') return;
    card.dataset.spotlightBound = '1';
    card.addEventListener('pointermove', (e) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', e.clientX - rect.left + 'px');
      card.style.setProperty('--my', e.clientY - rect.top + 'px');
    });
  };
  if (hasFinePointer) {
    document.querySelectorAll('[data-spotlight]').forEach(attachSpotlight);
  }

  // 8. Dynamic Medium articles (merges live RSS feed with static archive, newest on top + search & topic filters)
  const mediumContainer = document.getElementById('mediumPosts');
  if (mediumContainer) {
    const feedUrl = mediumContainer.getAttribute('data-medium-feed');
    const blogCountEl = document.getElementById('blogCount');
    const blogCountLabelEl = document.getElementById('blogCountLabel');
    const baselineScript = document.getElementById('mediumPostsData');
    const topicFiltersEl = document.getElementById('articleTopicFilters');
    const searchInputEl = document.getElementById('articleSearch');
    const emptyStateEl = document.getElementById('articlesEmpty');
    const resetFiltersBtn = document.getElementById('resetArticleFilters');
    const CACHE_TTL_MS = 10 * 60 * 1000;
    const SVG_NS = 'http://www.w3.org/2000/svg';

    const TAG_OVERRIDES = {
      ai: 'AI',
      ml: 'ML',
      llm: 'LLM',
      llms: 'LLMs',
      ios: 'iOS',
      kmp: 'KMP',
      api: 'API',
      apis: 'APIs',
      sdk: 'SDK',
      ui: 'UI',
      ux: 'UX',
      'ci-cd': 'CI/CD',
      devops: 'DevOps',
      'kotlin-multiplatform': 'Kotlin Multiplatform',
      'jetpack-compose': 'Jetpack Compose',
      graphql: 'GraphQL',
      sql: 'SQL',
      nosql: 'NoSQL'
    };

    const normalizeSpace = (str) => String(str || '').replace(/\s+/g, ' ').trim();

    const truncateWords = (text, maxWords) => {
      const words = normalizeSpace(text).split(' ').filter(Boolean);
      if (words.length <= maxWords) return words.join(' ');
      return words.slice(0, maxWords).join(' ').replace(/[.,;:-]+$/, '') + '…';
    };

    const parseMediumDate = (raw) => {
      const str = String(raw || '').trim();
      if (!str) return null;
      const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}$/.test(str)
        ? str.replace(/\s+/, 'T') + 'Z'
        : str;
      const d = new Date(normalized);
      return Number.isNaN(d.getTime()) ? null : d;
    };

    const formatDisplayDate = (isoDate) => {
      const d = parseMediumDate(isoDate);
      if (!d) return '';
      try {
        return new Intl.DateTimeFormat('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
          timeZone: 'UTC'
        }).format(d);
      } catch (e) {
        return d.toDateString();
      }
    };

    const sanitizeHttpUrl = (rawUrl) => {
      try {
        const parsed = new URL(String(rawUrl || '').trim());
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
        parsed.searchParams.delete('source');
        return parsed.toString();
      } catch (e) {
        return '';
      }
    };

    const extractPostId = (guid, url) => {
      const guidMatch = String(guid || '').match(/\/p\/([a-f0-9]+)/i);
      if (guidMatch) return guidMatch[1].toLowerCase();
      const slugMatch = String(url || '').match(/-([a-f0-9]{8,})(?:$|\?)/i);
      if (slugMatch) return slugMatch[1].toLowerCase();
      return url;
    };

    const formatTag = (raw) => {
      const cleaned = String(raw || '').trim().toLowerCase();
      if (!cleaned) return '';
      if (TAG_OVERRIDES[cleaned]) return TAG_OVERRIDES[cleaned];
      return cleaned
        .replace(/_/g, '-')
        .split('-')
        .filter(Boolean)
        .map((part) => TAG_OVERRIDES[part] || part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
    };

    const extractExcerpt = (htmlStr, title) => {
      if (!htmlStr || typeof DOMParser === 'undefined') return '';
      try {
        const doc = new DOMParser().parseFromString(String(htmlStr), 'text/html');
        doc.querySelectorAll('.medium-feed-link, .medium-feed-image, figure, figcaption, pre, code, script, style')
          .forEach((node) => node.remove());

        const snippetEl = doc.querySelector('.medium-feed-snippet');
        if (snippetEl && normalizeSpace(snippetEl.textContent)) {
          return truncateWords(snippetEl.textContent, 30);
        }

        const normTitle = normalizeSpace(title).toLowerCase().replace(/[?.!]+$/, '');
        const paragraphs = Array.from(doc.querySelectorAll('p'))
          .map((p) => normalizeSpace(p.textContent))
          .filter((txt) => txt && !txt.toLowerCase().startsWith('continue reading on medium'));

        const chosen = [];
        for (let i = 0; i < paragraphs.length; i += 1) {
          const text = paragraphs[i];
          if (!chosen.length && text.toLowerCase().replace(/[?.!]+$/, '') === normTitle) {
            continue;
          }
          chosen.push(text);
          if (chosen.join(' ').split(' ').length >= 28) break;
        }

        if (!chosen.length && paragraphs.length) {
          chosen.push(paragraphs[0]);
        }
        return truncateWords(chosen.join(' '), 28);
      } catch (e) {
        return '';
      }
    };

    const createExternalIcon = () => {
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('width', '15');
      svg.setAttribute('height', '15');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', 'none');
      svg.setAttribute('stroke', 'currentColor');
      svg.setAttribute('stroke-width', '2');
      svg.setAttribute('stroke-linecap', 'round');
      svg.setAttribute('stroke-linejoin', 'round');
      svg.setAttribute('aria-hidden', 'true');

      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6');
      const polyline = document.createElementNS(SVG_NS, 'polyline');
      polyline.setAttribute('points', '15 3 21 3 21 9');
      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', '10');
      line.setAttribute('y1', '14');
      line.setAttribute('x2', '21');
      line.setAttribute('y2', '3');

      svg.appendChild(path);
      svg.appendChild(polyline);
      svg.appendChild(line);
      return svg;
    };

    const createBlogCard = (post, index, isFeatured) => {
      const link = document.createElement('a');
      link.className = isFeatured
        ? 'blog-card blog-card-featured glass-card'
        : 'blog-card glass-card';
      link.setAttribute('data-spotlight', '');
      link.href = post.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';

      const top = document.createElement('div');
      top.className = 'blog-card-top';

      const metaLeft = document.createElement('div');
      metaLeft.className = 'blog-meta-left';

      if (isFeatured) {
        const badge = document.createElement('span');
        badge.className = 'blog-latest-badge';
        badge.textContent = 'Latest Article';
        metaLeft.appendChild(badge);
      }

      const timeEl = document.createElement('time');
      timeEl.className = 'blog-date';
      timeEl.setAttribute('datetime', post.date);
      timeEl.textContent = formatDisplayDate(post.date);
      metaLeft.appendChild(timeEl);

      top.appendChild(metaLeft);

      const tagList = document.createElement('div');
      tagList.className = 'tag-list';
      (post.tags || []).slice(0, 4).forEach((tag) => {
        const pill = document.createElement('span');
        pill.className = 'tag-pill';
        pill.textContent = tag;
        tagList.appendChild(pill);
      });
      top.appendChild(tagList);

      const titleEl = document.createElement('h2');
      titleEl.className = 'blog-card-title';
      titleEl.textContent = post.title;

      const excerptEl = document.createElement('p');
      excerptEl.className = 'blog-card-excerpt';
      excerptEl.textContent = post.excerpt || '';

      const readMore = document.createElement('span');
      readMore.className = 'blog-read-more';
      const readLabel = document.createElement('span');
      readLabel.textContent = 'Read article on Medium';
      readMore.appendChild(readLabel);
      readMore.appendChild(createExternalIcon());

      link.appendChild(top);
      link.appendChild(titleEl);
      if (post.excerpt) link.appendChild(excerptEl);
      link.appendChild(readMore);

      attachSpotlight(link);
      return link;
    };

    const postsSignature = (list) =>
      list.map((p) => [p.id, p.title, p.date, p.url].join('|')).join('\n');

    let baselinePosts = [];
    if (baselineScript) {
      try {
        const parsed = JSON.parse(baselineScript.textContent || '[]');
        if (Array.isArray(parsed)) baselinePosts = parsed;
      } catch (e) {}
    }

    let currentPosts = baselinePosts.slice();
    let activeTopic = 'all';
    let searchQuery = '';

    const updateArticleCount = (count) => {
      if (blogCountEl) blogCountEl.textContent = String(count);
      if (blogCountLabelEl) blogCountLabelEl.textContent = count === 1 ? 'Article' : 'Articles';
    };

    const renderTopicPills = (posts) => {
      if (!topicFiltersEl) return;
      const counts = new Map();
      const labels = new Map();
      posts.forEach((post) => {
        (post.tags || []).forEach((tag) => {
          const key = String(tag || '').trim().toLowerCase();
          if (!key) return;
          counts.set(key, (counts.get(key) || 0) + 1);
          if (!labels.has(key)) labels.set(key, tag);
        });
      });

      const topTopics = Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([key]) => ({ key, label: labels.get(key) }));

      if (activeTopic !== 'all' && !topTopics.some((t) => t.key === activeTopic)) {
        activeTopic = 'all';
      }

      const fragment = document.createDocumentFragment();
      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'filter-pill' + (activeTopic === 'all' ? ' is-active' : '');
      allBtn.setAttribute('role', 'tab');
      allBtn.setAttribute('aria-selected', String(activeTopic === 'all'));
      allBtn.setAttribute('data-topic', 'all');
      allBtn.textContent = 'All';
      fragment.appendChild(allBtn);

      topTopics.forEach(({ key, label }) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'filter-pill' + (activeTopic === key ? ' is-active' : '');
        btn.setAttribute('role', 'tab');
        btn.setAttribute('aria-selected', String(activeTopic === key));
        btn.setAttribute('data-topic', key);
        btn.textContent = label;
        fragment.appendChild(btn);
      });

      topicFiltersEl.replaceChildren(fragment);
    };

    const renderFilteredPosts = () => {
      const q = normalizeSpace(searchQuery).toLowerCase();
      const isUnfiltered = activeTopic === 'all' && !q;

      const filtered = currentPosts.filter((post) => {
        const tags = Array.isArray(post.tags) ? post.tags : [];
        if (activeTopic !== 'all') {
          const hasTag = tags.some((t) => String(t).toLowerCase() === activeTopic);
          if (!hasTag) return false;
        }
        if (q) {
          const haystack = [post.title, post.excerpt, tags.join(' ')].join(' ').toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      });

      const fragment = document.createDocumentFragment();
      filtered.forEach((post, idx) => {
        fragment.appendChild(createBlogCard(post, idx, isUnfiltered && idx === 0));
      });
      mediumContainer.replaceChildren(fragment);

      if (emptyStateEl) {
        emptyStateEl.hidden = filtered.length > 0;
      }
    };

    if (topicFiltersEl) {
      topicFiltersEl.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-topic]');
        if (!btn) return;
        activeTopic = btn.getAttribute('data-topic') || 'all';
        topicFiltersEl.querySelectorAll('[data-topic]').forEach((el) => {
          const isActive = el === btn;
          el.classList.toggle('is-active', isActive);
          el.setAttribute('aria-selected', String(isActive));
        });
        renderFilteredPosts();
      });
    }

    if (searchInputEl) {
      searchInputEl.addEventListener('input', () => {
        searchQuery = searchInputEl.value || '';
        renderFilteredPosts();
      });
    }

    if (resetFiltersBtn) {
      resetFiltersBtn.addEventListener('click', () => {
        activeTopic = 'all';
        searchQuery = '';
        if (searchInputEl) searchInputEl.value = '';
        renderTopicPills(currentPosts);
        renderFilteredPosts();
      });
    }

    const mergeAndRender = (liveItems) => {
      if (!Array.isArray(liveItems) || !liveItems.length) return;

      const byId = new Map();
      baselinePosts.forEach((post) => {
        const cleanUrl = sanitizeHttpUrl(post.url);
        if (!cleanUrl || !post.title) return;
        const id = String(post.id || extractPostId('', cleanUrl)).toLowerCase();
        byId.set(id, {
          id: id,
          title: normalizeSpace(post.title),
          url: cleanUrl,
          date: post.date,
          excerpt: post.excerpt || '',
          tags: Array.isArray(post.tags) ? post.tags : []
        });
      });

      liveItems.forEach((item) => {
        const title = normalizeSpace(item.title);
        const url = sanitizeHttpUrl(item.link);
        const parsedDate = parseMediumDate(item.pubDate);
        if (!title || !url || !parsedDate) return;

        const id = extractPostId(item.guid, url);
        const existing = byId.get(id);
        const excerpt = extractExcerpt(item.description || item.content, title) || (existing && existing.excerpt) || '';

        const seenTags = new Set();
        const tags = [];
        (Array.isArray(item.categories) ? item.categories : []).forEach((rawTag) => {
          const formatted = formatTag(rawTag);
          if (formatted && !seenTags.has(formatted.toLowerCase())) {
            seenTags.add(formatted.toLowerCase());
            tags.push(formatted);
          }
        });

        byId.set(id, {
          id: id,
          title: title,
          url: url,
          date: parsedDate.toISOString().replace(/\.\d{3}Z$/, 'Z'),
          excerpt: excerpt,
          tags: tags.length ? tags : (existing ? existing.tags : [])
        });
      });

      const merged = Array.from(byId.values()).sort((a, b) => {
        const ta = (parseMediumDate(a.date) || new Date(0)).getTime();
        const tb = (parseMediumDate(b.date) || new Date(0)).getTime();
        return tb - ta;
      });

      updateArticleCount(merged.length);

      if (postsSignature(merged) === postsSignature(currentPosts)) {
        return;
      }

      currentPosts = merged;
      renderTopicPills(currentPosts);
      renderFilteredPosts();
    };

    if (feedUrl && typeof window.fetch === 'function') {
      const cacheKey = 'mediumFeedCache:v1:' + feedUrl;
      let cachedItems = null;
      try {
        const rawCache = sessionStorage.getItem(cacheKey);
        if (rawCache) {
          const parsedCache = JSON.parse(rawCache);
          if (parsedCache && Date.now() - parsedCache.ts < CACHE_TTL_MS && Array.isArray(parsedCache.items)) {
            cachedItems = parsedCache.items;
          }
        }
      } catch (e) {}

      if (cachedItems) {
        mergeAndRender(cachedItems);
      } else {
        const apiUrl = 'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(feedUrl);
        fetch(apiUrl, { headers: { Accept: 'application/json' } })
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (!data || data.status !== 'ok' || !Array.isArray(data.items)) return;
            try {
              sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), items: data.items }));
            } catch (e) {}
            mergeAndRender(data.items);
          })
          .catch(() => {
            // Static Jekyll-rendered Medium posts remain visible on network/API failure
          });
      }
    }
  }
})();
