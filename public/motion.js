/* =================================================================
   NutriSearch — motion.js
   "The Label Comes Alive" — rich motion graphics & micro-interactions
   Runs after script.js; respects prefers-reduced-motion throughout.
   ================================================================= */

(function () {
    'use strict';

    /* ── Reduced-motion guard ── */
    const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    /* ── Touch device guard ── */
    const IS_TOUCH = window.matchMedia('(hover: none)').matches ||
                     'ontouchstart' in window;


    /* =========================
       0. SCROLL PROGRESS BAR
    ========================= */
    function initScrollProgress() {
        function update() {
            const h = document.documentElement;
            const scrolled = h.scrollTop || document.body.scrollTop;
            const max = h.scrollHeight - h.clientHeight;
            const pct = max > 0 ? (scrolled / max * 100).toFixed(1) : 0;
            document.documentElement.style.setProperty('--scroll-progress', pct + '%');
        }
        window.addEventListener('scroll', update, { passive: true });
        update();
    }


    /* =========================
       1. NAVBAR MORPH ON SCROLL
    ========================= */
    function initNavbar() {
        const navbar = document.querySelector('.navbar');
        if (!navbar) return;

        function update() {
            const scrolled = window.scrollY > 20;
            navbar.classList.toggle('scrolled', scrolled);
        }

        window.addEventListener('scroll', update, { passive: true });
        update();
    }


    /* =========================
       2. CUSTOM CURSOR (desktop only)
    ========================= */
    function initCursor() {
        if (IS_TOUCH || REDUCED) return;

        /* Create elements */
        const dot  = document.createElement('div');
        dot.className  = 'cursor-dot';
        const ring = document.createElement('div');
        ring.className = 'cursor-ring';
        document.body.append(dot, ring);

        document.addEventListener('pointermove', function (e) {
            /* Keep both cursor marks anchored to the real pointer position. */
            dot.style.left  = e.clientX + 'px';
            dot.style.top   = e.clientY + 'px';
            ring.style.left = e.clientX + 'px';
            ring.style.top  = e.clientY + 'px';
        }, { passive: true });

        /* Expand ring over interactive elements */
        document.addEventListener('mouseover', function (e) {
            if (e.target.closest('a, button, [role="button"], input, select, textarea, .product-card, .suggestion-chip, .filter-chip, .option-chip')) {
                ring.classList.add('hovering');
            }
        });
        document.addEventListener('mouseout', function (e) {
            if (e.target.closest('a, button, [role="button"], input, select, textarea, .product-card, .suggestion-chip, .filter-chip, .option-chip')) {
                ring.classList.remove('hovering');
            }
        });
    }


    /* =========================
       3. PAGE TRANSITION OVERLAY
    ========================= */
    function initPageTransitions() {
        if (REDUCED) return;

        const overlay = document.createElement('div');
        overlay.className = 'page-transition-overlay';
        document.body.appendChild(overlay);

        /* Intercept same-origin link clicks */
        document.addEventListener('click', function (e) {
            const link = e.target.closest('a[href]');
            if (!link) return;
            const href = link.getAttribute('href');
            if (!href || href.startsWith('#') || href.startsWith('http') ||
                href.startsWith('mailto') || link.target === '_blank') return;

            e.preventDefault();
            overlay.classList.add('active');

            setTimeout(function () {
                window.location.href = href;
            }, 260);
        });

        /* Fade in on load */
        window.addEventListener('pageshow', function () {
            overlay.classList.remove('active');
        });
    }


    /* =========================
       4. THEME TOGGLE: circular reveal
    ========================= */
    function initThemeReveal() {
        /* Enhance existing theme toggle with View Transitions API */
        const btn = document.querySelector('.theme-toggle');
        if (!btn) return;

        btn.addEventListener('click', function (e) {
            if (REDUCED || !document.startViewTransition) return;
            /* The actual theme change happens in script.js.
               We just need to trigger the view transition wrapper. */
            /* Position the clip origin at the button */
            const rect = btn.getBoundingClientRect();
            const cx = rect.left + rect.width  / 2;
            const cy = rect.top  + rect.height / 2;
            const maxR = Math.hypot(
                Math.max(cx, window.innerWidth  - cx),
                Math.max(cy, window.innerHeight - cy)
            );

            document.documentElement.style.setProperty('--vt-cx', cx + 'px');
            document.documentElement.style.setProperty('--vt-cy', cy + 'px');
            document.documentElement.style.setProperty('--vt-r',  maxR + 'px');
        }, true); /* capture so it fires before script.js's listener */
    }

    /* Inject View-Transitions keyframes once */
    (function injectVTStyles() {
        const style = document.createElement('style');
        style.textContent = `
            @keyframes vtReveal {
                from { clip-path: circle(0 at var(--vt-cx, 50%) var(--vt-cy, 50%)); }
                to   { clip-path: circle(var(--vt-r, 100%) at var(--vt-cx, 50%) var(--vt-cy, 50%)); }
            }
            ::view-transition-new(root) {
                animation: vtReveal 0.5s ease-out;
            }
            ::view-transition-old(root) {
                animation: none;
            }
        `;
        document.head.appendChild(style);
    })();


    /* =========================
       5. HERO ANIMATIONS (index.html)
    ========================= */
    function initHero() {
        const hero = document.querySelector('.hero');
        if (!hero) return;

        /* ── 5a. Word-by-word headline reveal ── */
        const h1 = hero.querySelector('h1');
        if (h1) {
            /* Split each text node into word wrappers */
            function wrapWords(el) {
                const nodes = Array.from(el.childNodes);
                nodes.forEach(function (node) {
                    if (node.nodeType === Node.TEXT_NODE) {
                        const words = node.textContent.split(/(\s+)/);
                        const frag = document.createDocumentFragment();
                        words.forEach(function (w) {
                            if (w.trim() === '') {
                                frag.appendChild(document.createTextNode(w));
                            } else {
                                const outer = document.createElement('span');
                                outer.className = 'word-reveal';
                                const inner = document.createElement('span');
                                inner.className = 'word-inner';
                                inner.textContent = w;
                                outer.appendChild(inner);
                                frag.appendChild(outer);
                            }
                        });
                        el.replaceChild(frag, node);
                    }
                });
            }

            if (!REDUCED) {
                wrapWords(h1);
                /* Stagger reveal */
                const reveals = h1.querySelectorAll('.word-reveal');
                reveals.forEach(function (el, i) {
                    setTimeout(function () {
                        el.classList.add('revealed');
                    }, 100 + i * 80);
                });
            }
        }

        /* ── 5b. Hero description fade-up ── */
        const desc = hero.querySelector('.hero-description');
        if (desc) {
            if (REDUCED) {
                desc.style.opacity = '1';
            } else {
                setTimeout(function () { desc.classList.add('visible'); }, 600);
            }
        }

        /* ── 5c. Badge animate-in ── */
        const badge = hero.querySelector('.badge');
        if (badge) {
            if (REDUCED) {
                badge.style.opacity = '1';
            } else {
                setTimeout(function () { badge.classList.add('visible'); }, 100);
            }
        }

        /* ── 5d. Nutri-bar chips fall in ── */
        const chips = hero.querySelectorAll('.nutri-bar-chip');
        if (chips.length && !REDUCED) {
            chips.forEach(function (chip, i) {
                setTimeout(function () {
                    chip.classList.add('settled');
                }, 900 + i * 100);
            });

            /* Magnet hover: nudge neighbours */
            chips.forEach(function (chip, i) {
                chip.addEventListener('mouseenter', function () {
                    chips.forEach(function (c, j) {
                        if (c !== chip) {
                            c.classList.add('nudged');
                            setTimeout(function () { c.classList.remove('nudged'); }, 300);
                        }
                    });
                });
            });
        } else if (chips.length && REDUCED) {
            chips.forEach(function (chip) { chip.classList.add('settled'); });
        }

        /* ── 5e. Suggestion chips stagger in ── */
        const suggChips = document.querySelectorAll('.suggestion-chip');
        if (!REDUCED) {
            suggChips.forEach(function (chip, i) {
                setTimeout(function () { chip.classList.add('visible'); }, 800 + i * 90);
            });
        } else {
            suggChips.forEach(function (c) { c.classList.add('visible'); });
        }

        /* ── 5f. Floating pack silhouettes with parallax ── */
        initFloatPacks(hero);

        /* ── 5g. Barcode scanner line + search focus ── */
        initBarcode(hero);

        /* ── 5h. How-it-works SVG stroke animations ── */
        initHowItWorks();

        /* ── 5i. Counter count-up on scroll ── */
        initCounters();

        /* ── 5j. SDG cards 3D tilt ── */
        initSDGCards();
    }

    /* ── Floating pack silhouettes ── */
    function initFloatPacks(hero) {
        const container = hero.querySelector('.hero-floats');
        if (!container || REDUCED) return;

        /* Pack definitions: [x%, y%, size, rotation] */
        const packs = [
            { x: 8,  y: 15, size: 90, rot: -18, label: 'noodles' },
            { x: 85, y: 10, size: 70, rot: 12,  label: 'milk' },
            { x: 5,  y: 65, size: 60, rot: 8,   label: 'biscuit' },
            { x: 88, y: 60, size: 80, rot: -10, label: 'juice' },
            { x: 50, y: 5,  size: 50, rot: 20,  label: 'can' },
        ];

        const svgShapes = {
            noodles: `<svg width="90" height="80" viewBox="0 0 90 80" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="5" y="20" width="80" height="55" rx="8" stroke="currentColor" stroke-width="2"/><rect x="15" y="8" width="60" height="18" rx="4" stroke="currentColor" stroke-width="2"/><line x1="20" y1="38" x2="70" y2="38" stroke="currentColor" stroke-width="1.5"/><line x1="20" y1="48" x2="70" y2="48" stroke="currentColor" stroke-width="1.5"/><line x1="20" y1="58" x2="55" y2="58" stroke="currentColor" stroke-width="1.5"/></svg>`,
            milk:    `<svg width="60" height="90" viewBox="0 0 60 90" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="10" y="20" width="40" height="65" rx="4" stroke="currentColor" stroke-width="2"/><polygon points="10,20 20,5 40,5 50,20" stroke="currentColor" stroke-width="2" fill="none"/><line x1="15" y1="40" x2="45" y2="40" stroke="currentColor" stroke-width="1.5"/><line x1="15" y1="50" x2="45" y2="50" stroke="currentColor" stroke-width="1.5"/></svg>`,
            biscuit: `<svg width="80" height="60" viewBox="0 0 80 60" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="4" y="4" width="72" height="52" rx="8" stroke="currentColor" stroke-width="2"/><rect x="12" y="12" width="56" height="36" rx="4" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4 3"/><circle cx="30" cy="30" r="4" stroke="currentColor" stroke-width="1.5"/><circle cx="50" cy="30" r="4" stroke="currentColor" stroke-width="1.5"/></svg>`,
            juice:   `<svg width="55" height="90" viewBox="0 0 55 90" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="8" y="15" width="39" height="70" rx="6" stroke="currentColor" stroke-width="2"/><rect x="13" y="6" width="29" height="14" rx="3" stroke="currentColor" stroke-width="2"/><ellipse cx="27" cy="50" rx="12" ry="12" stroke="currentColor" stroke-width="1.5"/><line x1="27" y1="38" x2="27" y2="62" stroke="currentColor" stroke-width="1.5"/><line x1="15" y1="50" x2="39" y2="50" stroke="currentColor" stroke-width="1.5"/></svg>`,
            can:     `<svg width="50" height="70" viewBox="0 0 50 70" fill="none" xmlns="http://www.w3.org/2000/svg"><ellipse cx="25" cy="12" rx="18" ry="7" stroke="currentColor" stroke-width="2"/><ellipse cx="25" cy="58" rx="18" ry="7" stroke="currentColor" stroke-width="2"/><line x1="7" y1="12" x2="7" y2="58" stroke="currentColor" stroke-width="2"/><line x1="43" y1="12" x2="43" y2="58" stroke="currentColor" stroke-width="2"/></svg>`,
        };

        packs.forEach(function (p) {
            const el = document.createElement('div');
            el.className = 'float-pack';
            el.innerHTML = svgShapes[p.label] || '';
            el.style.left    = p.x + '%';
            el.style.top     = p.y + '%';
            el.style.transform = 'rotate(' + p.rot + 'deg)';
            el.style.color   = 'var(--text-primary)';
            el.dataset.baseX = p.x;
            el.dataset.baseY = p.y;
            el.dataset.rot   = p.rot;
            container.appendChild(el);
        });

        const floatEls = container.querySelectorAll('.float-pack');

        /* Idle float animation */
        floatEls.forEach(function (el, i) {
            const amp  = 6 + i * 2;
            const dur  = 4000 + i * 700;
            const off  = i * 1200;
            let start  = null;

            function tick(ts) {
                if (!start) start = ts - off;
                const t = (ts - start) / dur;
                const dy = Math.sin(t * Math.PI * 2) * amp;
                const baseRot = parseFloat(el.dataset.rot || 0);
                const dr = Math.sin(t * Math.PI * 2 + 1) * 2;
                el.style.transform = 'translateY(' + dy + 'px) rotate(' + (baseRot + dr) + 'deg)';
                requestAnimationFrame(tick);
            }
            requestAnimationFrame(tick);
        });

        /* Mouse parallax */
        document.addEventListener('mousemove', function (e) {
            if (REDUCED) return;
            const cx = window.innerWidth  / 2;
            const cy = window.innerHeight / 2;
            const dx = (e.clientX - cx) / cx;
            const dy = (e.clientY - cy) / cy;

            floatEls.forEach(function (el, i) {
                const depth = 10 + i * 4;
                el.style.marginLeft = (dx * depth * -1) + 'px';
                el.style.marginTop  = (dy * depth * -1) + 'px';
            });
        });
    }

    /* ── Barcode decoration ── */
    function initBarcode(hero) {
        const wrap = hero.querySelector('.barcode-wrap');
        if (!wrap) return;

        const searchInput = document.getElementById('searchInput');
        if (searchInput) {
            searchInput.addEventListener('focus', function () {
                wrap.classList.add('focused');
            });
            searchInput.addEventListener('blur', function () {
                wrap.classList.remove('focused');
            });
        }
    }

    /* ── How it works SVG stroke animations ── */
    function initHowItWorks() {
        const steps = document.querySelectorAll('.how-step');
        if (!steps.length) return;

        const obs = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.add('in-view');
                    obs.unobserve(entry.target);
                }
            });
        }, { threshold: 0.4 });

        steps.forEach(function (s) { obs.observe(s); });
    }

    /* ── Counter count-up ── */
    function initCounters() {
        const nums = document.querySelectorAll('.counter-num[data-target]');
        if (!nums.length) return;

        const obs = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                const el     = entry.target;
                const target = parseInt(el.dataset.target, 10);
                const suffix = el.dataset.suffix || '';
                obs.unobserve(el);

                if (REDUCED) {
                    el.textContent = target.toLocaleString() + suffix;
                    return;
                }

                const duration = 1600;
                const start    = performance.now();
                function tick(ts) {
                    const elapsed = ts - start;
                    const progress = Math.min(elapsed / duration, 1);
                    /* ease-out quart */
                    const eased = 1 - Math.pow(1 - progress, 4);
                    el.textContent = Math.round(eased * target).toLocaleString() + suffix;
                    if (progress < 1) requestAnimationFrame(tick);
                }
                requestAnimationFrame(tick);
            });
        }, { threshold: 0.5 });

        nums.forEach(function (el) { obs.observe(el); });
    }

    /* ── SDG cards 3D tilt ── */
    function initSDGCards() {
        if (REDUCED || IS_TOUCH) return;
        const cards = document.querySelectorAll('.sdg-card');
        cards.forEach(function (card) {
            card.addEventListener('mousemove', function (e) {
                const rect = card.getBoundingClientRect();
                const cx   = rect.left + rect.width  / 2;
                const cy   = rect.top  + rect.height / 2;
                const dx   = (e.clientX - cx) / (rect.width  / 2);
                const dy   = (e.clientY - cy) / (rect.height / 2);
                card.style.transform =
                    'perspective(600px) rotateX(' + (-dy * 8) + 'deg) rotateY(' + (dx * 8) + 'deg) translateY(-4px)';
                card.style.boxShadow = 'var(--shadow-md)';
            });
            card.addEventListener('mouseleave', function () {
                card.style.transform = '';
                card.style.boxShadow = '';
            });
        });
    }


    /* =========================
       6. RESULTS PAGE
    ========================= */
    function initResults() {
        const grid = document.getElementById('productGrid');
        if (!grid) return;

        /* ── Skeleton while loading ── */
        const statusEl = document.getElementById('status');

        function showSkeleton() {
            const skGrid = document.createElement('div');
            skGrid.className = 'skeleton-grid';
            skGrid.id = 'skeletonGrid';
            for (let i = 0; i < 8; i++) {
                const card = document.createElement('div');
                card.className = 'skeleton-card';
                skGrid.appendChild(card);
            }

            const scannerWrap = document.createElement('div');
            scannerWrap.className = 'skeleton-scanner';
            const line = document.createElement('div');
            line.className = 'scanner-line-anim';
            scannerWrap.appendChild(line);
            const txt = document.createElement('span');
            txt.textContent = 'Searching...';
            scannerWrap.appendChild(txt);

            if (statusEl) statusEl.after(scannerWrap, skGrid);
            return { skGrid, scannerWrap };
        }

        function hideSkeleton(sk) {
            if (sk) {
                sk.skGrid    && sk.skGrid.remove();
                sk.scannerWrap && sk.scannerWrap.remove();
            }
        }

        /* Intercept showStatus to show/hide skeleton */
        const origShowStatus = window.showStatus;
        let skeleton = null;

        if (typeof origShowStatus === 'function') {
            window.showStatus = function (msg, isErr) {
                if (msg === 'Searching...') {
                    if (!skeleton) skeleton = showSkeleton();
                    if (statusEl) statusEl.textContent = '';
                    return;
                }
                hideSkeleton(skeleton);
                skeleton = null;
                origShowStatus(msg, isErr);
            };
        }

        /* ── Card stagger-in with MutationObserver ── */
        const mo = new MutationObserver(function (mutations) {
            mutations.forEach(function (m) {
                m.addedNodes.forEach(function (node) {
                    if (node.classList && node.classList.contains('product-card')) {
                        /* Get sibling index */
                        const idx = Array.from(grid.children).indexOf(node);
                        if (!REDUCED) {
                            setTimeout(function () {
                                node.classList.add('card-visible');
                            }, idx * 60);
                        } else {
                            node.classList.add('card-visible');
                        }
                    }
                });
            });
        });

        mo.observe(grid, { childList: true });

        /* ── Filter chip animated highlight ── */
        /* Active chip styling owns its underline; no row-wide floating bar. */

        /* ── FLIP animation for filter re-flow ── */
        initFlipFilter(grid);
    }

    function initFilterHighlight() {
        const chips = document.querySelectorAll('.filter-chip');
        if (!chips.length || REDUCED) return;

        const bar  = document.createElement('div');
        bar.className = 'filter-chips-track';
        const wrap = document.querySelector('.filter-chips');
        if (!wrap) return;
        wrap.style.position = 'relative';
        wrap.appendChild(bar);

        function moveBar(chip) {
            const wRect = wrap.getBoundingClientRect();
            const cRect = chip.getBoundingClientRect();
            bar.style.left  = (cRect.left - wRect.left) + 'px';
            bar.style.width = cRect.width + 'px';
            bar.style.bottom = '0';
        }

        chips.forEach(function (chip) {
            if (chip.classList.contains('active')) moveBar(chip);
            chip.addEventListener('click', function () { moveBar(chip); });
        });
    }

    function initFlipFilter(grid) {
        if (REDUCED) return;

        /* Capture positions before filter change, animate to new positions */
        const chips = document.querySelectorAll('.filter-chip');
        chips.forEach(function (chip) {
            chip.addEventListener('click', function () {
                /* Capture first */
                const first = {};
                Array.from(grid.children).forEach(function (card) {
                    const r = card.getBoundingClientRect();
                    first[card] = { x: r.left, y: r.top };
                });

                /* Wait for DOM update then animate */
                requestAnimationFrame(function () {
                    requestAnimationFrame(function () {
                        Array.from(grid.children).forEach(function (card) {
                            const prev = first[card];
                            if (!prev) { card.classList.add('card-visible'); return; }
                            const r = card.getBoundingClientRect();
                            const dx = prev.x - r.left;
                            const dy = prev.y - r.top;
                            if (dx !== 0 || dy !== 0) {
                                card.style.transition = 'none';
                                card.style.transform  = 'translate(' + dx + 'px,' + dy + 'px)';
                                requestAnimationFrame(function () {
                                    card.style.transition = 'transform 0.4s cubic-bezier(0.16,1,0.3,1), opacity 0.4s ease';
                                    card.style.transform  = '';
                                    card.style.opacity    = '1';
                                });
                            }
                        });
                    });
                });
            });
        });
    }


    /* =========================
       7. PRODUCT PAGE
    ========================= */
    function initProduct() {
        const layout = document.getElementById('productLayout');
        if (!layout) return;

        /* ── Page-enter animation ── */
        setTimeout(function () { layout.classList.add('in'); }, 50);

        /* ── Product image scale-in ── */
        const imgBox = document.querySelector('.product-image');
        if (imgBox) {
            setTimeout(function () { imgBox.classList.add('in'); }, 100);
        }

        /* ── Nutri-badge ring draw + flip ── */
        initNutriBadge();

        /* ── Highlight tags pop-in ── */
        initHighlightTags();

        /* ── Nutrition table progress bars + count-up ── */
        initNutritionRows();

        /* ── Summary word-by-word fade ── */
        initSummaryFade();

        /* ── Save button heart burst ── */
        initSaveBtn();
    }

    function initNutriBadge() {
        const badge = document.getElementById('detailBadge');
        if (!badge) return;

        /* Wrap the badge in .nutri-badge-wrap + ring SVG */
        const wrap = document.createElement('span');
        wrap.className = 'nutri-badge-wrap';

        const size = 56; /* matches .nutri-lg = 44px + padding */
        const ringSVG = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        ringSVG.setAttribute('viewBox', '0 0 56 56');
        ringSVG.setAttribute('width',  '56');
        ringSVG.setAttribute('height', '56');
        ringSVG.classList.add('nutri-ring-svg');

        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('cx', '28');
        circle.setAttribute('cy', '28');
        circle.setAttribute('r',  '26');
        circle.classList.add('nutri-ring-circle');

        /* Colour the ring to match the score */
        const scoreClass = Array.from(badge.classList).find(function (c) { return c.startsWith('nutri-') && c !== 'nutri-badge' && c !== 'nutri-lg' && c !== 'nutri-est' && c !== 'nutri-unknown'; });
        const ringColours = { 'nutri-a':'#038141','nutri-b':'#85bb2f','nutri-c':'#fecb02','nutri-d':'#ee8100','nutri-e':'#e63e11','nutri-unknown':'#82918A' };
        circle.style.stroke = ringColours[scoreClass] || 'var(--primary)';

        /* Dashed for estimated */
        if (badge.classList.contains('nutri-est')) {
            circle.style.strokeDasharray = '8 4';
        }

        ringSVG.appendChild(circle);
        badge.parentNode.insertBefore(wrap, badge);
        wrap.appendChild(ringSVG);
        wrap.appendChild(badge);

        if (!REDUCED) {
            setTimeout(function () { wrap.classList.add('ring-drawn'); }, 300);
        } else {
            wrap.classList.add('ring-drawn');
        }
    }

    function initHighlightTags() {
        /* MutationObserver watches #detailHighlights for added tags */
        const container = document.getElementById('detailHighlights');
        if (!container) return;

        function animateTags(tags) {
            tags.forEach(function (tag, i) {
                if (REDUCED) return;
                const delay = i * 80;
                setTimeout(function () {
                    if (tag.classList.contains('tag-warn')) {
                        tag.classList.add('anim-pop');
                        setTimeout(function () { tag.classList.add('anim-shake'); }, 200);
                    } else if (tag.classList.contains('tag-good')) {
                        tag.classList.add('anim-pop');
                        setTimeout(function () { tag.classList.add('anim-pulse'); }, 200);
                    } else {
                        tag.classList.add('anim-pop');
                    }
                }, delay);
            });
        }

        const mo = new MutationObserver(function () {
            const tags = Array.from(container.querySelectorAll('.tag, .tag-warn, .tag-good'));
            if (tags.length) animateTags(tags);
        });
        mo.observe(container, { childList: true });
    }

    function initNutritionRows() {
        const container = document.getElementById('detailNutrition');
        if (!container) return;

        /* Max values per nutrient label (per 100 g visual ref) */
        const maxValues = {
            'Energy': 900, 'Fat': 100, 'Saturated fat': 50,
            'Carbohydrates': 100, 'Sugars': 100, 'Fibre': 30,
            'Proteins': 100, 'Salt': 10, 'Sodium': 4,
        };

        /* Traffic-light colour logic */
        function barColor(label, value) {
            const high = { 'Fat':17.5,'Saturated fat':5,'Sugars':22.5,'Salt':1.5,'Sodium':0.6 };
            const low  = { 'Fibre':3,'Proteins':12 };
            if (high[label] !== undefined) {
                return value > high[label] ? 'bar-red' : (value > high[label]*0.5 ? 'bar-amber' : 'bar-green');
            }
            if (low[label] !== undefined) {
                return value >= low[label] ? 'bar-green' : 'bar-amber';
            }
            return 'bar-green';
        }

        const mo = new MutationObserver(function () {
            const rows = Array.from(container.querySelectorAll('.nutrition-row'));
            if (!rows.length) return;

            /* Rebuild each row with a progress bar */
            rows.forEach(function (row) {
                if (row.dataset.enhanced) return;
                row.dataset.enhanced = '1';

                const labelEl = row.querySelector('span');
                const valueEl = row.querySelector('strong');
                if (!labelEl || !valueEl) return;

                const rawText  = valueEl.textContent || '';
                const numMatch = rawText.match(/[\d.]+/);
                const numVal   = numMatch ? parseFloat(numMatch[0]) : 0;
                const label    = labelEl.textContent || '';

                /* Restructure for top-row + bar */
                const topRow = document.createElement('div');
                topRow.className = 'nutrition-row-top';
                topRow.appendChild(labelEl.cloneNode(true));
                topRow.appendChild(valueEl.cloneNode(true));

                const barWrap = document.createElement('div');
                barWrap.className = 'nutrition-bar-wrap';
                const bar = document.createElement('div');
                bar.className = 'nutrition-bar ' + barColor(label, numVal);
                barWrap.appendChild(bar);

                row.innerHTML = '';
                row.appendChild(topRow);
                row.appendChild(barWrap);

                /* Animate bar width on first visible */
                const maxVal = maxValues[label] || 100;
                const pct    = Math.min(numVal / maxVal * 100, 100);

                const obs = new IntersectionObserver(function (entries) {
                    if (entries[0].isIntersecting) {
                        setTimeout(function () { bar.style.width = pct + '%'; }, 100);
                        obs.disconnect();
                    }
                }, { threshold: 0.1 });
                obs.observe(row);

                /* Count-up for the value */
                if (!REDUCED) {
                    const unit   = rawText.replace(/[\d.]+/, '').trim();
                    const dispEl = topRow.querySelector('strong');
                    if (dispEl) {
                        dispEl.textContent = '0 ' + unit;
                        const obs2 = new IntersectionObserver(function (entries) {
                            if (!entries[0].isIntersecting) return;
                            obs2.disconnect();
                            const dur   = 1200;
                            const start = performance.now();
                            function tick(ts) {
                                const p = Math.min((ts - start) / dur, 1);
                                const e = 1 - Math.pow(1 - p, 3);
                                const v = (e * numVal).toFixed(numVal < 10 ? 1 : 0);
                                dispEl.textContent = v + ' ' + unit;
                                if (p < 1) requestAnimationFrame(tick);
                            }
                            requestAnimationFrame(tick);
                        }, { threshold: 0.1 });
                        obs2.observe(row);
                    }
                }
            });
        });

        mo.observe(container, { childList: true });
    }

    function initSummaryFade() {
        const summary = document.getElementById('detailSummary');
        if (!summary || REDUCED) return;

        const mo = new MutationObserver(function () {
            const text = summary.textContent;
            if (!text || text.trim().length === 0) return;
            const words = text.split(/(\s+)/);
            summary.textContent = '';
            words.forEach(function (word, i) {
                const span = document.createElement('span');
                if (word.trim() === '') {
                    span.textContent = word;
                } else {
                    span.className = 'summary-word';
                    span.textContent = word;
                    span.style.animationDelay = (i * 30) + 'ms';
                }
                summary.appendChild(span);
            });
            mo.disconnect();
        });

        mo.observe(summary, { childList: true, characterData: true, subtree: true });
    }

    function initSaveBtn() {
        const btn = document.getElementById('saveBtn');
        if (!btn) return;

        btn.addEventListener('click', function () {
            if (REDUCED) return;
            btn.classList.remove('burst');
            /* Force reflow */
            void btn.offsetWidth;
            btn.classList.add('burst');
            btn.addEventListener('animationend', function () {
                btn.classList.remove('burst');
            }, { once: true });
        });
    }


    /* =========================
       8. PROFILE PAGE — Animated rings
    ========================= */
    function initProfile() {
        const profile = document.getElementById('profile');
        if (!profile) return;

        /* ── Circular ring targets ── */
        initTargetRings();

        /* ── Option chip spring animation ── */
        initOptionChips();

        /* ── Save button loading -> tick ── */
        initProfileSave();
    }

    function updateDailyTargets() {
        const get = function (id) { return document.getElementById(id); };
        const age = Number(get('age') && get('age').value);
        const height = Number(get('height') && get('height').value);
        const weight = Number(get('weight') && get('weight').value);
        const sex = (get('sex') && get('sex').value || '').toLowerCase();
        const selected = function (field) {
            const group = document.querySelector('[data-profile-field="' + field + '"]');
            const chip = group && group.querySelector('.option-chip.active');
            return chip ? chip.textContent.trim().toLowerCase() : '';
        };
        const activity = selected('activityLevel');
        const factor = activity.includes('very') ? 1.725 : activity.includes('moderately') ? 1.55 : activity.includes('lightly') ? 1.375 : activity.includes('sedentary') ? 1.2 : 1.4;
        let calories = 2000;
        let protein = 50;
        let estimated = false;
        if (weight > 0) {
            protein = Math.round(weight * 0.8);
            estimated = true;
        }
        if (age > 0 && height > 0 && weight > 0 && (sex === 'male' || sex === 'female')) {
            const bmr = 10 * weight + 6.25 * height - 5 * age + (sex === 'male' ? 5 : -161);
            const goal = selected('goal');
            const adjustment = goal.includes('lose') ? 0.9 : goal.includes('build') ? 1.1 : 1;
            calories = Math.round((bmr * factor * adjustment) / 50) * 50;
            estimated = true;
        }
        const values = {
            targetCalories: calories.toLocaleString() + ' kcal',
            targetProtein: protein + ' g',
            targetSugar: '≤50 g',
            targetSodium: '≤2.3 g'
        };
        Object.keys(values).forEach(function (id) {
            const el = get(id);
            if (el) el.textContent = values[id];
        });
        const note = get('dailyTargetsNote');
        if (note) note.textContent = estimated
            ? 'Estimated from your profile where available; sugar and sodium are general daily reference limits. For general information only.'
            : 'General adult reference values. Add age, height, weight and sex in your profile for an estimated calorie target; these figures are general information, not medical advice.';
    }
    window.updateDailyTargets = updateDailyTargets;

    function initTargetRings() {
        /* Rings are inside .stat-card; each has id: targetCalories, targetProtein, etc.
           We watch for text changes on those elements. */
        const targetIds = ['targetCalories', 'targetProtein', 'targetSugar', 'targetSodium'];
        const maxVals   = { targetCalories: 2500, targetProtein: 60, targetSugar: 50, targetSodium: 2.3 };

        targetIds.forEach(function (id) {
            const el = document.getElementById(id);
            if (!el) return;

            const card = el.closest('.stat-card');
            if (!card) return;

            /* Build ring if not already there */
            if (card.querySelector('.ring-wrap')) return;

            const wrap = document.createElement('div');
            wrap.className = 'ring-wrap';

            const svgNS = 'http://www.w3.org/2000/svg';
            const svg   = document.createElementNS(svgNS, 'svg');
            svg.setAttribute('viewBox', '0 0 56 56');
            svg.setAttribute('width', '56');
            svg.setAttribute('height', '56');
            svg.classList.add('ring-svg');

            const bgCircle = document.createElementNS(svgNS, 'circle');
            bgCircle.setAttribute('cx', '28'); bgCircle.setAttribute('cy', '28'); bgCircle.setAttribute('r', '22');
            bgCircle.classList.add('ring-bg');

            const fillCircle = document.createElementNS(svgNS, 'circle');
            fillCircle.setAttribute('cx', '28'); fillCircle.setAttribute('cy', '28'); fillCircle.setAttribute('r', '22');
            fillCircle.classList.add('ring-fill');
            fillCircle.id = id + 'Ring';

            svg.append(bgCircle, fillCircle);

            const label = document.createElement('div');
            label.className = 'ring-label';
            label.textContent = el.textContent || '0';

            wrap.append(svg, label);
            card.insertAdjacentElement('afterbegin', wrap);

            /* Watch target element for updates */
            const mo = new MutationObserver(function () {
                animateRing(id, label, fillCircle, maxVals[id]);
            });
            mo.observe(el, { childList: true, characterData: true, subtree: true });
        });
        updateDailyTargets();
        ['age', 'sex', 'height', 'weight'].forEach(function (id) {
            const input = document.getElementById(id);
            if (input) {
                input.addEventListener('input', updateDailyTargets);
                input.addEventListener('change', updateDailyTargets);
            }
        });
        document.querySelectorAll('.option-group[data-profile-field="activityLevel"], .option-group[data-profile-field="goal"]').forEach(function (group) {
            group.addEventListener('click', function () { setTimeout(updateDailyTargets, 0); });
        });
        const loadStatus = document.getElementById('profileLoadStatus');
        if (loadStatus) new MutationObserver(updateDailyTargets).observe(loadStatus, { childList: true, characterData: true, subtree: true });
    }

    function animateRing(id, labelEl, fillCircle, maxVal) {
        const el  = document.getElementById(id);
        if (!el) return;
        const raw = el.textContent.trim();
        const num = parseFloat(raw.replace(/[^0-9.]/g, '')) || 0;
        const pct = Math.min(num / maxVal, 1);
        const circumference = 2 * Math.PI * 22; /* ~138.2 */

        if (!REDUCED) {
            const dur   = 1400;
            const start = performance.now();
            function tick(ts) {
                const p = Math.min((ts - start) / dur, 1);
                const e = 1 - Math.pow(1 - p, 3);
                const offset = circumference * (1 - e * pct);
                fillCircle.style.strokeDashoffset = offset;
                labelEl.textContent = Math.round(e * num) + (raw.includes('g') ? 'g' : (raw.includes('kcal') ? '' : ''));
                if (p < 1) requestAnimationFrame(tick);
                else labelEl.textContent = raw; /* restore exact text */
            }
            requestAnimationFrame(tick);
        } else {
            fillCircle.style.strokeDashoffset = circumference * (1 - pct);
            labelEl.textContent = raw;
        }
    }

    function initOptionChips() {
        /* Already handled in script.js; just add the springy scale */
        document.querySelectorAll('.option-chip').forEach(function (chip) {
            chip.addEventListener('click', function () {
                if (REDUCED) return;
                chip.style.transition = 'transform 0.3s cubic-bezier(0.34,1.56,0.64,1)';
                chip.style.transform  = 'scale(1.08)';
                setTimeout(function () { chip.style.transform = ''; }, 300);
            });
        });
    }

    function initProfileSave() {
        const btn = document.getElementById('saveProfileBtn');
        if (!btn) return;

        const form = document.getElementById('personalisationForm');
        if (!form) return;

        form.addEventListener('submit', function () {
            if (REDUCED) return;
            btn.classList.add('saving');
        });

        /* Observe profileMessage for success */
        const msg = document.getElementById('profileMessage');
        if (msg) {
            const mo = new MutationObserver(function () {
                btn.classList.remove('saving');
                if (msg.classList.contains('is-success') && !msg.hidden) {
                    btn.classList.add('success');
                    setTimeout(function () { btn.classList.remove('success'); }, 2500);
                }
            });
            mo.observe(msg, { attributes: true, childList: true, characterData: true });
        }
    }


    /* =========================
       9. AUTH PAGES — Shake errors, draw check
    ========================= */
    function initAuth() {
        const forms = document.querySelectorAll('.auth-form');
        if (!forms.length) return;

        /* ── Input error shake ── */
        const authMsg = document.getElementById('authMessage');
        if (authMsg) {
            const mo = new MutationObserver(function () {
                if (!authMsg.hidden && !authMsg.classList.contains('is-success') && !REDUCED) {
                    /* Shake the first visible input-box */
                    const boxes = document.querySelectorAll('.input-box');
                    boxes.forEach(function (box) {
                        box.classList.remove('shake');
                        void box.offsetWidth;
                        box.classList.add('shake');
                    });
                }
            });
            mo.observe(authMsg, { attributes: true, childList: true, characterData: true });
        }

        /* ── Animated focus underlines (CSS handles it via ::after) ── */

        /* ── Floating label shapes in auth-brand ── */
        const brand = document.querySelector('.auth-brand');
        if (brand) {
            const shapes = document.createElement('div');
            shapes.className = 'auth-shapes';
            const shapeData = [
                { w: 44, h: 22, top: '20%', left: '10%', rot: -20 },
                { w: 60, h: 20, top: '50%', left: '5%', rot: 15 },
                { w: 36, h: 36, top: '70%', left: '60%', rot: 30 },
            ];
            shapeData.forEach(function (s) {
                const el = document.createElement('div');
                el.className = 'auth-shape';
                el.style.width  = s.w + 'px';
                el.style.height = s.h + 'px';
                el.style.top    = s.top;
                el.style.left   = s.left;
                el.style.transform = 'rotate(' + s.rot + 'deg)';
                shapes.appendChild(el);
            });
            brand.appendChild(shapes);
        }
    }


    /* =========================
       10. MAGNETIC BUTTONS
    ========================= */
    function initMagneticButtons() {
        if (IS_TOUCH || REDUCED) return;

        document.querySelectorAll('.btn-primary, .search-form button').forEach(function (btn) {
            btn.addEventListener('mousemove', function (e) {
                const rect = btn.getBoundingClientRect();
                const cx   = rect.left + rect.width  / 2;
                const cy   = rect.top  + rect.height / 2;
                const dx   = (e.clientX - cx) * 0.3;
                const dy   = (e.clientY - cy) * 0.3;
                btn.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
            });

            btn.addEventListener('mouseleave', function () {
                btn.style.transform = '';
            });
        });
    }


    /* =========================
       11. SUGGESTION CHIPS MAGNET
    ========================= */
    function initMagneticChips() {
        if (IS_TOUCH || REDUCED) return;

        document.querySelectorAll('.suggestion-chip').forEach(function (chip) {
            chip.addEventListener('mousemove', function (e) {
                const rect = chip.getBoundingClientRect();
                const cx   = rect.left + rect.width  / 2;
                const cy   = rect.top  + rect.height / 2;
                const dx   = (e.clientX - cx) * 0.25;
                const dy   = (e.clientY - cy) * 0.25;
                chip.style.transform = 'translateY(-2px) scale(1.05) translate(' + dx + 'px,' + dy + 'px)';
            });
            chip.addEventListener('mouseleave', function () {
                chip.style.transform = '';
            });
        });
    }


    /* =========================
       12. GLOBAL SCROLL-REVEAL
    ========================= */
    function initScrollReveal() {
        if (REDUCED) return;

        const obs = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (entry.isIntersecting) {
                    entry.target.classList.add('visible');
                    obs.unobserve(entry.target);
                }
            });
        }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });

        document.querySelectorAll('.feature-card, .sdg-card, .how-step, .counter-item').forEach(function (el) {
            el.style.opacity = '0';
            el.style.transform = 'translateY(20px)';
            el.style.transition = 'opacity 0.5s var(--ease-out), transform 0.5s var(--ease-spring)';
            obs.observe(el);
        });

        document.addEventListener('agy-reveal', function (e) {
            const el = e.target;
            el.style.opacity  = '1';
            el.style.transform = 'translateY(0)';
        });

        /* Trigger IntersectionObserver "visible" class */
        document.querySelectorAll('.feature-card, .sdg-card, .how-step, .counter-item').forEach(function (el) {
            el._revealObs = obs;
        });

        /* Reuse obs for the .visible class approach */
        document.querySelectorAll('.feature-card, .sdg-card, .how-step, .counter-item').forEach(function (el) {
            const inner = new IntersectionObserver(function (entries) {
                if (entries[0].isIntersecting) {
                    el.style.opacity  = '1';
                    el.style.transform = 'translateY(0)';
                    inner.disconnect();
                }
            }, { threshold: 0.1 });
            inner.observe(el);
        });
    }


    /* =========================
       BOOT
    ========================= */
    function boot() {
        initScrollProgress();
        initNavbar();
        initCursor();
        initPageTransitions();
        initThemeReveal();
        initHero();
        initResults();
        initProduct();
        initProfile();
        initAuth();
        initMagneticButtons();
        initMagneticChips();
        initScrollReveal();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

})();
