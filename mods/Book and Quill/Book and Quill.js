// =====================================================================
// 📖 Book and Quill (Libro y pluma), como en Minecraft
// Parte del Modo Jugar (scripts/play-mode.js): usa su estado y sus funciones con window.mbwPlayK (K).
//
//  · Se craftea con un libro + un saco de tinta + una pluma (sin forma fija) → "Libro y pluma".
//  · Clic derecho con él en la mano (en el celular: tocar) abre el libro para escribir: hasta 50 páginas de 256 letras.
//    Tab / Shift+Tab o las flechas cambian de página; "Listo" guarda; "Firmar" le pone título y tu nombre.
//  · Firmado queda como "Libro escrito": ya no se edita y cualquiera lo lee con clic derecho.
//  · Todo va DENTRO del objeto (es un "book" con extras.type = "quill" / "written"), así que viaja con él: si lo tiras, lo
//    guardas en un cofre o se lo das a otro jugador, el otro lo puede leer. En Mine Blocks sigue siendo un libro normal.
// =====================================================================
(function () {
    'use strict';
    const K = window.mbwPlayK; if (!K) return;
    const { S, W, addDrop, closeModals, hud, inv, isEmpty, modOn, myNameNet, selIndex, selItem, snd, tr } = K;

    const MAX_PAGES = 50, MAX_CHARS = 256, MAX_TITLE = 32;
    const kindOf = (id, ex) => (id === 'book' && ex && typeof ex === 'object' && (ex.type === 'quill' || ex.type === 'written')) ? ex.type : '';
    const isBook = (it) => !!(it && !isEmpty(it) && kindOf(it[0], it[3]));
    const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? v[k] : m));
    const pagesOf = (ex) => {
        const p = Array.isArray(ex && ex.pages) ? ex.pages.map((x) => String(x == null ? '' : x).slice(0, MAX_CHARS)).slice(0, MAX_PAGES) : [];
        return p.length ? p : [''];
    };
    const touch = () => document.body.classList.contains('is-touch');

    // ------------------------------------------------------------------ 🍳 la receta (solo con el mod puesto)
    (function () {
        const R = window.MB_RECIPES; if (!Array.isArray(R) || R.some((r) => r && r.mbweId === 'bookquill')) return;
        R.push({ t: 'contains', o: ['book', 1, 0, { type: 'quill', pages: [''] }], i: [{ ty: 'book', exactExtras: 1, extra: {} }, 'ink', 'feather'], mod: 'books', mbweId: 'bookquill', books: true });
    })();

    // ------------------------------------------------------------------ 🖼 los íconos: el libro del juego con una pluma o con una hoja escrita
    //  (se dibujan en todos lados: barra, inventario, cofres, objetos tirados y en la mano)
    const PIX = {
        quill: [['#ffffff', [[13, 0], [14, 0], [12, 1], [13, 1], [14, 1], [11, 2], [12, 2], [13, 2], [10, 3], [11, 3], [12, 3], [10, 4], [11, 4]]],
            ['#c9c9c9', [[14, 2], [13, 3], [12, 4], [11, 5]]],
            ['#3a3a3a', [[9, 5], [10, 5], [9, 6], [8, 7]]],
            ['#111111', [[7, 8], [6, 9]]]],
        written: [['#efe4c2', [[6, 6], [7, 6], [8, 6], [9, 6], [10, 6], [6, 7], [10, 7], [6, 8], [10, 8], [6, 9], [10, 9], [6, 10], [10, 10], [6, 11], [7, 11], [8, 11], [9, 11], [10, 11]]],
            ['#efe4c2', [[7, 7], [7, 9], [9, 10], [8, 10]]],
            ['#5a4632', [[7, 8], [8, 8], [9, 8], [8, 7], [9, 7], [7, 10], [8, 9], [9, 9]]]],
    };
    const base = window.drawItemIcon;
    if (typeof base === 'function' && !base.__books) {
        const wrapped = function (ctx, ro, itemId, extras, dx, dy, dw, dh) {
            base.apply(this, arguments);
            const k = kindOf(itemId, extras); if (!k || !PIX[k]) return;
            const sx = dw / 16, sy = dh / 16;
            ctx.save();
            PIX[k].forEach(function (g) { ctx.fillStyle = g[0]; g[1].forEach(function (p) { ctx.fillRect(Math.floor(dx + p[0] * sx), Math.floor(dy + p[1] * sy), Math.ceil(sx), Math.ceil(sy)); }); });
            ctx.restore();
        };
        wrapped.__books = true;
        window.drawItemIcon = wrapped;
    }

    // ------------------------------------------------------------------ 🏷 nombres, tooltip y la ayuda de la mano
    function bookName(it) {
        const ex = it && it[3]; const k = kindOf(it && it[0], ex);
        if (k === 'written') return String(ex.title || '').trim() || tr('bk_written', 'Written Book');
        if (k === 'quill') return tr('bk_quill', 'Book and Quill');
        return null;
    }
    function bookHint(it) {
        if (!modOn('books') || !isBook(it)) return '';
        const w = it[3].type === 'written';
        return touch() ? (w ? tr('bk_hint_read_t', 'Tap to read') : tr('bk_hint_write_t', 'Tap to write'))
            : (w ? tr('bk_hint_read', 'Right-click to read') : tr('bk_hint_write', 'Right-click to write'));
    }
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    // (el tooltip del inventario: scripts/player-inventory.js lo pide con window.mbwBookTip)
    window.mbwBookTip = function (id, ex) {
        const k = kindOf(id, ex); if (!k) return null;
        const n = pagesOf(ex).length, pg = n === 1 ? tr('bk_page1', '1 page') : fill(tr('bk_pages', '{n} pages'), { n: n });
        if (k === 'quill') return '<strong>' + esc(tr('bk_quill', 'Book and Quill')) + '</strong>';
        return '<strong style="color:#FFE45C">' + esc(String(ex.title || '').trim() || tr('bk_written', 'Written Book')) + '</strong>'
            + '<span style="display:block;color:#BFBFBF;margin-top:3px">' + esc(fill(tr('bk_by', 'by {name}'), { name: String(ex.author || '?') })) + '</span>'
            + '<span style="display:block;color:#8A8A8A">' + esc(pg) + '</span>';
    };
    window.mbwBookName = function (id, ex) { return bookName([id, 1, 0, ex]); };

    // ------------------------------------------------------------------ 📖 la ventana del libro
    let el = null;
    function mk(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
    function btn(cls, txt, fn) { const b = mk('button', 'bk-btn ' + (cls || ''), txt); b.type = 'button'; b.addEventListener('click', function (e) { e.stopPropagation(); fn(); }); return b; }
    function ensure() {
        if (el) return el;
        el = mk('div', 'bk-overlay'); el.id = 'play-book';
        ['pointerdown', 'pointerup', 'click', 'wheel', 'contextmenu', 'keyup'].forEach(function (n) { el.addEventListener(n, function (e) { e.stopPropagation(); if (n === 'contextmenu') e.preventDefault(); }); });
        el.addEventListener('keydown', function (e) {
            e.stopPropagation();
            if (!S.book) return;
            if (e.key === 'Escape') { e.preventDefault(); if (S.book.mode === 'sign') { S.book.mode = 'write'; draw(); } else bookClose(); return; }
            if (e.key === 'Tab' && S.book.mode !== 'sign') { e.preventDefault(); turn(e.shiftKey ? -1 : 1); return; }
            if (S.book.mode === 'read' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'PageUp' || e.key === 'PageDown')) { e.preventDefault(); turn(e.key === 'ArrowLeft' || e.key === 'PageUp' ? -1 : 1); }
            if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); turn(e.key === 'PageUp' ? -1 : 1); }
        });
        document.body.appendChild(el);
        return el;
    }
    // el objeto que se está usando (si lo movieron de casilla mientras estaba abierto, se busca)
    function liveItem() {
        const B = S.book; if (!B) return null;
        const L = inv(); if (L[B.idx] === B.it) return B.it;
        for (let i = 0; i < L.length; i++) if (L[i] === B.it) { B.idx = i; return B.it; }
        return null;
    }
    function save() {
        const B = S.book; if (!B || B.mode === 'read') return;
        const it = liveItem(); if (!it) return;
        let n = B.pages.length; while (n > 1 && !B.pages[n - 1]) n--;          // (las páginas vacías del final no se guardan)
        it[3] = Object.assign({}, it[3], { type: 'quill', pages: B.pages.slice(0, n) });
        hud.dirty = true;
    }
    function bookOpen() {
        if (!S.playing || !modOn('books')) return false;
        const it = selItem(); if (!isBook(it)) return false;
        closeModals();
        const written = it[3].type === 'written';
        // (una pila de libros y pluma: se escribe en uno solo, los demás se quedan en blanco)
        if (!written && it[1] > 1) {
            const rest = it[1] - 1, L = inv(), me = selIndex(); it[1] = 1;
            let free = -1; for (let i = 0; i < 45; i++) if (i !== me && isEmpty(L[i])) { free = i; break; }
            if (free >= 0) L[free] = ['book', rest, 0, { type: 'quill', pages: [''] }];      // (en otra casilla: si no, se volvían a juntar)
            else { const w = W(); addDrop('book', w.worldX, w.worldY, rest, 0, { type: 'quill', pages: [''] }); }
        }
        S.book = { it: it, idx: selIndex(), mode: written ? 'read' : 'write', page: 0, pages: pagesOf(it[3]), title: '' };
        S.keys = {};
        ensure().style.display = 'flex';
        snd('cloth', { vol: .35 });
        draw();
        return true;
    }
    function bookClose() {
        if (!S.book) return;
        save();
        S.book = null;
        if (el) { el.style.display = 'none'; el.textContent = ''; }
        hud.dirty = true;
    }
    function turn(d) {
        const B = S.book; if (!B) return;
        if (B.mode === 'write') {
            const ta = el.querySelector('textarea'); if (ta) B.pages[B.page] = ta.value;
            if (d > 0 && B.page === B.pages.length - 1) {                     // ➕ (en la última: una hoja nueva, si esta ya tiene algo)
                if (B.pages.length >= MAX_PAGES || !B.pages[B.page]) return;
                B.pages.push('');
            }
        }
        const np = Math.max(0, Math.min(B.pages.length - 1, B.page + d));
        if (np === B.page) return;
        B.page = np; snd('cloth', { vol: .3 }); save(); draw();
    }
    function sign() {
        const B = S.book; if (!B) return;
        const t = String(B.title || '').trim().slice(0, MAX_TITLE); if (!t) return;
        const it = liveItem(); if (!it) { bookClose(); return; }
        let n = B.pages.length; while (n > 1 && !B.pages[n - 1]) n--;
        it[3] = { type: 'written', title: t, author: String((myNameNet && myNameNet()) || localStorage.getItem('mbw_username') || 'Player').slice(0, 40), pages: B.pages.slice(0, n), gen: 0 };
        S.book = null;
        if (el) { el.style.display = 'none'; el.textContent = ''; }
        snd('levelup', { vol: .35 });
        hud.dirty = true;
    }
    function arrows(B) {
        const box = mk('div', 'bk-arrows');
        const l = btn('bk-sq bk-l', '', function () { turn(-1); }); l.setAttribute('aria-label', tr('bk_prev', 'Previous page')); l.disabled = B.page === 0;
        const r = btn('bk-sq bk-r', '', function () { turn(1); }); r.setAttribute('aria-label', tr('bk_next', 'Next page'));
        r.disabled = B.mode === 'read' ? B.page >= B.pages.length - 1 : (B.page >= B.pages.length - 1 && (B.pages.length >= MAX_PAGES || !B.pages[B.page]));
        box.appendChild(l); box.appendChild(r);
        return box;
    }
    function draw() {
        const B = S.book; if (!B || !el) return;
        el.textContent = '';
        const wrap = mk('div', 'bk-wrap');
        const pageInfo = fill(tr('bk_page', 'Page {n} of {m}'), { n: B.page + 1, m: B.pages.length });
        const it = liveItem(), ex = (it && it[3]) || {};
        const book = mk('div', 'bk-book'), paper = mk('div', 'bk-paper');
        book.appendChild(paper);
        if (B.mode === 'write') {
            wrap.appendChild(mk('div', 'bk-cap', tr('bk_quill', 'Book and Quill')));
            paper.appendChild(mk('div', 'bk-pg', pageInfo));
            const ta = mk('textarea', 'bk-ta');
            ta.value = B.pages[B.page] || ''; ta.maxLength = MAX_CHARS; ta.spellcheck = false;
            ta.setAttribute('aria-label', pageInfo);
            const cnt = mk('div', 'bk-cnt');
            let prev = ta.value;
            const upd = function () { cnt.textContent = ta.value.length + '/' + MAX_CHARS; };
            ta.addEventListener('input', function () {
                if (ta.scrollHeight > ta.clientHeight + 2) {                    // (no cabe en la hoja: se deshace lo último)
                    const pos = Math.max(0, ta.selectionStart - (ta.value.length - prev.length));
                    ta.value = prev; ta.selectionStart = ta.selectionEnd = pos;
                }
                prev = ta.value; B.pages[B.page] = ta.value; upd(); save();
                const r = el.querySelector('.bk-r'); if (r) r.disabled = B.page >= B.pages.length - 1 && (B.pages.length >= MAX_PAGES || !B.pages[B.page]);
            });
            paper.appendChild(ta);
            const foot = mk('div', 'bk-foot'); foot.appendChild(arrows(B)); upd(); foot.appendChild(cnt); paper.appendChild(foot);
            wrap.appendChild(book);
            const row = mk('div', 'bk-row');
            row.appendChild(btn('', tr('bk_sign', 'Sign'), function () { const t = el.querySelector('textarea'); if (t) B.pages[B.page] = t.value; save(); B.mode = 'sign'; draw(); }));
            row.appendChild(btn('', tr('bk_done', 'Done'), bookClose));
            wrap.appendChild(row);
            el.appendChild(wrap);
            setTimeout(function () { try { ta.focus(); ta.selectionStart = ta.selectionEnd = ta.value.length; } catch (e) { /* nada */ } }, 0);
            return;
        }
        if (B.mode === 'sign') {
            wrap.appendChild(mk('div', 'bk-cap', tr('bk_sign_title', 'Sign book')));
            const lab = mk('label', 'bk-lab', tr('bk_title_label', 'Book title:'));
            const inp = mk('input', 'bk-in'); inp.type = 'text'; inp.maxLength = MAX_TITLE; inp.value = B.title || ''; inp.spellcheck = false; inp.id = 'bk-title-in'; lab.htmlFor = 'bk-title-in';
            paper.appendChild(lab); paper.appendChild(inp);
            paper.appendChild(mk('div', 'bk-by', fill(tr('bk_by', 'by {name}'), { name: (myNameNet && myNameNet()) || localStorage.getItem('mbw_username') || 'Player' })));
            paper.appendChild(mk('div', 'bk-hr'));
            paper.appendChild(mk('div', 'bk-note', tr('bk_sign_warn', 'Once signed, the book can no longer be edited. Other players will be able to read it.')));
            wrap.appendChild(book);
            const row = mk('div', 'bk-row');
            const ok = btn('', tr('bk_sign_close', 'Sign and close'), sign); ok.disabled = !String(B.title || '').trim();
            inp.addEventListener('input', function () { B.title = inp.value; ok.disabled = !inp.value.trim(); });
            inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); sign(); } });
            row.appendChild(ok);
            row.appendChild(btn('', tr('bk_cancel', 'Cancel'), function () { B.mode = 'write'; draw(); }));
            wrap.appendChild(row);
            el.appendChild(wrap);
            setTimeout(function () { try { inp.focus(); } catch (e) { /* nada */ } }, 0);
            return;
        }
        // 📖 leer (un libro firmado)
        const title = String(ex.title || '').trim() || tr('bk_written', 'Written Book');
        wrap.appendChild(mk('div', 'bk-cap', title));
        paper.appendChild(mk('div', 'bk-pg', pageInfo));
        if (B.page === 0) {
            paper.appendChild(mk('div', 'bk-ttl', title));
            paper.appendChild(mk('div', 'bk-by', fill(tr('bk_by', 'by {name}'), { name: String(ex.author || '?') })));
            paper.appendChild(mk('div', 'bk-hr'));
        }
        paper.appendChild(mk('div', 'bk-txt', B.pages[B.page] || ''));
        const foot = mk('div', 'bk-foot'); foot.appendChild(arrows(B)); paper.appendChild(foot);
        wrap.appendChild(book);
        const row = mk('div', 'bk-row'); const c = btn('', tr('bk_close', 'Close'), bookClose); row.appendChild(c); wrap.appendChild(row);
        el.appendChild(wrap);
        setTimeout(function () { try { c.focus(); } catch (e) { /* nada */ } }, 0);
    }

    // ⌨ con el libro abierto, una tecla que no cae dentro de la ventana (el foco se fue a la página) también es del libro
    window.addEventListener('keydown', function (e) {
        if (!S.book || !el || el.contains(e.target)) return;
        e.stopImmediatePropagation();
        if (e.key === 'Escape') { e.preventDefault(); if (S.book.mode === 'sign') { S.book.mode = 'write'; draw(); } else bookClose(); return; }
        if (e.key === 'Tab' && S.book.mode !== 'sign') { e.preventDefault(); turn(e.shiftKey ? -1 : 1); return; }
        const f = el.querySelector('textarea, input, .bk-row .bk-btn'); if (f) f.focus();   // (y lo que se escribe va al libro)
    }, true);
    // (si quitan el mod o se sale del modo jugar con el libro abierto)
    setInterval(function () { if (S.book && (!S.playing || !modOn('books'))) bookClose(); }, 500);

    K.def({
        bookUse: function () { return bookOpen(); },
        bookTap: function () { return modOn('books') && isBook(selItem()); },
        bookOpenNow: function () { return !!S.book; },
        bookClose: bookClose,
        bookName: bookName,
        bookHint: bookHint,
        bookCraftBlocked: function (c) { return !!(c && c.id === 'book' && kindOf('book', c.extras)); }
    });
    window.mbwBooks = { open: bookOpen, close: bookClose, isBook: isBook, isOpen: function () { return !!S.book; } };
})();
