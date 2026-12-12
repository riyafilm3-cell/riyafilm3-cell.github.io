/**
 * Choosing a folder on the studio's own computer.
 *
 * Photo Selection and AI Face both reach onto the studio's disk twice: once to read the
 * originals they are about to upload, and once to copy the chosen photographs back out.
 * Both used window.showDirectoryPicker directly, and both were wrong in the same two ways.
 *
 * It exists only in Chrome and Edge. In Safari and Firefox — and on every iPhone and iPad,
 * where even Chrome is Safari underneath — the call is not a function, so it threw before
 * the promise existed and the .catch() below it never ran. The studio pressed the button
 * and the page did nothing at all: no folder, no message, no clue that their browser was
 * the problem.
 *
 * And when it did exist, every refusal was swallowed into console.error. A cancelled
 * dialog, a folder the browser will not open, a permission turned down — all identical
 * from the outside, all silent, all reported to us as "the download is broken".
 *
 * So: one place that knows whether the browser can do this at all, turns each refusal into
 * a sentence somebody can act on, and tells cancelling apart from failing. Callers get a
 * handle, or null, and never an exception they have to decode.
 */
(function (window, document) {
    'use strict';

    function supported() {
        return typeof window.showDirectoryPicker === 'function';
    }

    /** Which browser this is, in the words a studio would use — for the message, nothing else. */
    function browserName() {
        var ua = (window.navigator && window.navigator.userAgent) || '';
        if (/iPhone|iPad|iPod/i.test(ua)) { return 'your iPhone or iPad'; }
        if (/Firefox\//i.test(ua)) { return 'Firefox'; }
        if (/Edg\//i.test(ua)) { return 'Edge'; }
        if (/OPR\/|Opera/i.test(ua)) { return 'Opera'; }
        if (/Chrome\//i.test(ua)) { return 'Chrome'; }
        if (/Safari\//i.test(ua)) { return 'Safari'; }
        return 'this browser';
    }

    /** The name with the preposition it reads with: "in Safari", but "on your iPad". */
    function browserPhrase() {
        var name = browserName();
        return (name.indexOf('your ') === 0 ? 'on ' : 'in ') + name;
    }

    /**
     * Why this browser cannot do it, and what to do instead.
     *
     * Chrome and Edge get their own wording, because telling somebody already in Chrome that
     * they should use Chrome reads like a fault in us rather than in their copy of it — and
     * the real causes there are an old version or an administrator's policy.
     */
    function supportMessage() {
        var name = browserName();

        if (name === 'Chrome' || name === 'Edge' || name === 'Opera') {
            return 'This copy of ' + name + ' cannot open a folder on your computer.\n\n' +
                   'That usually means it needs updating, or your office has turned the feature ' +
                   'off. Update ' + name + ' and try again, or use the online download instead.';
        }

        return 'Choosing a folder on your computer does not work ' + browserPhrase() + '.\n\n' +
               'It works only in Google Chrome or Microsoft Edge. On an iPhone or iPad it cannot ' +
               'work at all, because every browser there is Safari underneath.\n\n' +
               'Open this page in Chrome, or use the online download instead.';
    }

    /**
     * A refusal, in a sentence.
     *
     * AbortError is deliberately absent: it is the one case that is not a failure, and the
     * caller decides what to say about it, because "you did not choose a folder" reads very
     * differently next to an upload box and next to a download button.
     */
    function explain(error) {
        var name = (error && error.name) || '';
        var text = (error && error.message) || '';

        if (name === 'SecurityError') {
            return 'The browser blocked this folder.\n\n' +
                   'It does that for system folders and for some cloud-synced ones. ' +
                   'Try a folder on another drive — D: or E: — outside OneDrive.';
        }
        if (name === 'NotAllowedError') {
            // Chrome's own words, current first: "Allow" is what it says now; older copies
            // said "View files", "Edit files" or "Save changes" on the same button.
            return 'Permission to use that folder was refused.\n\n' +
                   'Press the button again, and when the browser asks "Allow this site to ' +
                   '…files?", press "Allow" (on some computers: "View files", "Edit files" ' +
                   'or "Save changes").';
        }
        if (name === 'NotFoundError') {
            return 'That folder could not be opened. It may have been moved or renamed, ' +
                   'or it may be a OneDrive folder whose files are not downloaded to this computer.';
        }
        if (name === 'TypeError') {
            return supportMessage();
        }
        return 'The folder could not be opened' + (name ? ' (' + name + ')' : '') + '.' +
               (text ? '\n\n' + text : '');
    }

    /**
     * Open the picker.
     *
     * Resolves with the folder, or with null when the studio chose nothing — cancelling is an
     * answer, not a fault, and nothing is said about it here. Anything else is reported through
     * onError as a finished sentence, and null comes back so the caller can simply stop.
     *
     * `purpose` gives the browser a name for the choice. Chrome keeps the last folder per name
     * and reopens there, which is the whole difference between picking a folder once and
     * walking down from Documents every single time.
     *
     * `startIn` is accepted but deliberately never passed by this app. It overrides where the
     * dialog opens on the first use of a name, and studios keep their photographs on D: or E:,
     * not in Pictures — sending them somewhere they have never kept a photograph is worse than
     * the browser's own guess, which is wherever they were last.
     */
    function open(opts) {
        opts = opts || {};
        var onError = typeof opts.onError === 'function' ? opts.onError : function (m) { window.alert(m); };

        if (!supported()) {
            onError(supportMessage());
            return Promise.resolve(null);
        }

        var ask = { mode: opts.mode === 'readwrite' ? 'readwrite' : 'read' };
        // Both of these are ignored by browsers that do not know them, which is the point.
        if (opts.purpose) { ask.id = String(opts.purpose); }
        if (opts.startIn) { ask.startIn = opts.startIn; }

        return window.showDirectoryPicker(ask).then(function (handle) {
            // The main way works on this computer after all: stop offering the ZIP up front.
            if (handle) { remember(false); }
            return handle || null;
        }).catch(function (error) {
            if (error && error.name === 'AbortError') {
                if (typeof opts.onCancel === 'function') { opts.onCancel(); }
                return null;
            }
            onError(explain(error));
            return null;
        });
    }

    /**
     * The older folder chooser, for computers where the one above never hands a folder over.
     *
     * On some machines showDirectoryPicker rejects with AbortError in every mode — read or
     * write, with or without a name — and Chrome shows no permission box at all, while the
     * plain <input webkitdirectory> on the same computer opens the same folder without
     * trouble. Measured on a studio's own Chrome 157, not guessed. So this is offered
     * beside the main button: it gives the page the files to read, and nothing else. It
     * cannot write a folder back, so the same folder is delivered as a ZIP (saveZip below).
     *
     * Chrome words its own confirmation "Upload N files to this site?". Nothing is sent
     * anywhere by this function; the files are only read in the page.
     *
     * Must be called straight from a click: the browser will not open a chooser otherwise.
     * Resolves with an array of File (each carrying webkitRelativePath), or null.
     */
    function pickClassic() {
        return new Promise(function (resolve) {
            var input = document.createElement('input');
            var settled = false;
            input.type = 'file';
            input.multiple = true;
            input.webkitdirectory = true;
            input.style.display = 'none';

            function finish(value) {
                if (settled) { return; }
                settled = true;
                input.remove();
                resolve(value);
            }

            input.addEventListener('change', function () {
                finish(Array.prototype.slice.call(input.files || []));
            });
            input.addEventListener('cancel', function () { finish(null); });
            document.body.appendChild(input);
            input.click();
        });
    }

    /*
     * The folder the main button makes, delivered as one ZIP file.
     *
     * The older chooser can read the originals but cannot write a folder beside them. So the
     * very same tree — function folders, Favorites, Client-Notes.csv — is packed into a ZIP
     * that lands in Downloads, and Windows' own "Extract All" turns it back into that folder.
     *
     * The photographs are STORED, not compressed: a JPEG does not shrink, and storing means
     * the ZIP is assembled from the studio's own files by reference. Nothing is copied into
     * memory, nothing is sent anywhere, and a 5 GB wedding costs no more RAM than one photo.
     * The only real work is the CRC every ZIP entry needs, read in 8 MB slices.
     * ZIP64 records are written when the archive passes 4 GB, which Windows reads.
     */
    var CRC_TABLE = (function () {
        var table = new Int32Array(256);
        for (var n = 0; n < 256; n++) {
            var c = n;
            for (var k = 0; k < 8; k++) { c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); }
            table[n] = c;
        }
        return table;
    })();

    function crc32OfBlob(blob, onBytes) {
        var CHUNK = 8 * 1024 * 1024;
        var crc = -1;
        var pos = 0;
        function step() {
            if (pos >= blob.size) { return Promise.resolve((crc ^ -1) >>> 0); }
            var end = Math.min(pos + CHUNK, blob.size);
            return blob.slice(pos, end).arrayBuffer().then(function (buf) {
                var bytes = new Uint8Array(buf);
                var t = CRC_TABLE;
                var c = crc;
                for (var i = 0, n = bytes.length; i < n; i++) {
                    c = t[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
                }
                crc = c;
                if (onBytes) { onBytes(end - pos); }
                pos = end;
                return step();
            });
        }
        return step();
    }

    function setU64(view, at, value) {
        view.setUint32(at, value % 0x100000000, true);
        view.setUint32(at + 4, Math.floor(value / 0x100000000), true);
    }

    function dosStamp(ms) {
        var d = new Date(ms || Date.now());
        if (d.getFullYear() < 1980) { d = new Date(1980, 0, 1); }
        return {
            time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
            date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
        };
    }

    /**
     * entries: [{ path: 'HALDI/IMG_1.JPG', file: File } | { path, text: '...' } | { path: 'Favorites', dir: true }]
     * Resolves with a Blob of the finished ZIP. onProgress(bytesDone, bytesTotal).
     */
    function buildZip(entries, onProgress) {
        var enc = new TextEncoder();
        var MAX32 = 0xFFFFFFFF;
        var items = entries.map(function (e) {
            if (e.dir) { return { path: String(e.path).replace(/\/*$/, '/'), dir: true, data: null, size: 0, when: Date.now() }; }
            var data = e.file ? e.file : new Blob([enc.encode(String(e.text == null ? '' : e.text))]);
            return { path: String(e.path), dir: false, data: data, size: data.size, when: e.file ? e.file.lastModified : Date.now() };
        });
        var total = items.reduce(function (n, it) { return n + it.size; }, 0);
        var done = 0;
        var parts = [];
        var central = [];
        var offset = 0;
        var i = 0;

        function next() {
            if (i >= items.length) { return Promise.resolve(finish()); }
            var it = items[i++];
            var crcP = it.dir ? Promise.resolve(0) : crc32OfBlob(it.data, function (b) {
                done += b;
                if (onProgress) { onProgress(done, total); }
            });
            return crcP.then(function (crc) {
                var name = enc.encode(it.path);
                var stamp = dosStamp(it.when);
                var big = it.size >= MAX32;
                var farOff = offset >= MAX32;
                var version = (big || farOff) ? 45 : 20;

                var localExtra = big ? 20 : 0;
                var lh = new ArrayBuffer(30 + name.length + localExtra);
                var l = new DataView(lh);
                l.setUint32(0, 0x04034b50, true);
                l.setUint16(4, version, true);
                l.setUint16(6, 0x0800, true);          // names are UTF-8
                l.setUint16(8, 0, true);               // stored
                l.setUint16(10, stamp.time, true);
                l.setUint16(12, stamp.date, true);
                l.setUint32(14, crc, true);
                l.setUint32(18, big ? MAX32 : it.size, true);
                l.setUint32(22, big ? MAX32 : it.size, true);
                l.setUint16(26, name.length, true);
                l.setUint16(28, localExtra, true);
                new Uint8Array(lh).set(name, 30);
                if (big) {
                    l.setUint16(30 + name.length, 0x0001, true);
                    l.setUint16(32 + name.length, 16, true);
                    setU64(l, 34 + name.length, it.size);
                    setU64(l, 42 + name.length, it.size);
                }

                var wide = [];
                if (big) { wide.push(it.size, it.size); }
                if (farOff) { wide.push(offset); }
                var centralExtra = wide.length ? 4 + 8 * wide.length : 0;
                var ch = new ArrayBuffer(46 + name.length + centralExtra);
                var c = new DataView(ch);
                c.setUint32(0, 0x02014b50, true);
                c.setUint16(4, version, true);
                c.setUint16(6, version, true);
                c.setUint16(8, 0x0800, true);
                c.setUint16(10, 0, true);
                c.setUint16(12, stamp.time, true);
                c.setUint16(14, stamp.date, true);
                c.setUint32(16, crc, true);
                c.setUint32(20, big ? MAX32 : it.size, true);
                c.setUint32(24, big ? MAX32 : it.size, true);
                c.setUint16(28, name.length, true);
                c.setUint16(30, centralExtra, true);
                c.setUint32(38, it.dir ? 0x10 : 0x20, true);
                c.setUint32(42, farOff ? MAX32 : offset, true);
                new Uint8Array(ch).set(name, 46);
                if (wide.length) {
                    c.setUint16(46 + name.length, 0x0001, true);
                    c.setUint16(48 + name.length, 8 * wide.length, true);
                    wide.forEach(function (v, k) { setU64(c, 50 + name.length + 8 * k, v); });
                }

                parts.push(lh);
                if (it.data) { parts.push(it.data); }
                central.push(ch);
                offset += lh.byteLength + it.size;
                return next();
            });
        }

        function finish() {
            var cdStart = offset;
            var cdSize = central.reduce(function (n, b) { return n + b.byteLength; }, 0);
            var count = items.length;
            var tail = [];
            if (count >= 0xFFFF || cdStart >= MAX32 || cdSize >= MAX32) {
                var z = new DataView(new ArrayBuffer(56));
                z.setUint32(0, 0x06064b50, true);
                setU64(z, 4, 44);
                z.setUint16(12, 45, true);
                z.setUint16(14, 45, true);
                setU64(z, 24, count);
                setU64(z, 32, count);
                setU64(z, 40, cdSize);
                setU64(z, 48, cdStart);
                var loc = new DataView(new ArrayBuffer(20));
                loc.setUint32(0, 0x07064b50, true);
                setU64(loc, 8, cdStart + cdSize);
                loc.setUint32(16, 1, true);
                tail.push(z.buffer, loc.buffer);
            }
            var e = new DataView(new ArrayBuffer(22));
            e.setUint32(0, 0x06054b50, true);
            e.setUint16(8, Math.min(count, 0xFFFF), true);
            e.setUint16(10, Math.min(count, 0xFFFF), true);
            e.setUint32(12, cdSize >= MAX32 ? MAX32 : cdSize, true);
            e.setUint32(16, cdStart >= MAX32 ? MAX32 : cdStart, true);
            tail.push(e.buffer);
            return new Blob(parts.concat(central, tail), { type: 'application/zip' });
        }

        return next();
    }

    var CLASSIC_KEY = 'photon-picker-classic';

    function remember(useClassic) {
        try {
            if (useClassic) { window.localStorage.setItem(CLASSIC_KEY, '1'); }
            else { window.localStorage.removeItem(CLASSIC_KEY); }
        } catch (e) { /* private window: nothing to remember, nothing breaks */ }
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, function (ch) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
        });
    }

    /**
     * Pack the entries and hand the ZIP to the browser as a download named `zipName`.
     * Shows its own progress box. Resolves once the download has been started.
     */
    function saveZip(zipName, entries) {
        var swal = window.Swal;
        if (swal) {
            swal.fire({
                title: 'Making the ZIP',
                html: 'Reading your photos on this computer: <b id="photonZipPct">0%</b><br>' +
                      '<small class="text-muted">Nothing is uploaded. Keep this page open.</small>',
                allowOutsideClick: false,
                allowEscapeKey: false,
                showConfirmButton: false,
                didOpen: function () { swal.showLoading(); }
            });
        }
        return buildZip(entries, function (done, total) {
            var el = document.getElementById('photonZipPct');
            if (el) { el.textContent = (total ? Math.floor(done * 100 / total) : 100) + '%'; }
        }).then(function (blob) {
            var url = URL.createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = zipName;
            a.style.display = 'none';
            document.body.appendChild(a);
            a.click();
            a.remove();
            // The ZIP is the studio's own files by reference; the link must outlive a slow
            // "Save as" box, and costs nothing while it waits.
            setTimeout(function () { URL.revokeObjectURL(url); }, 60 * 60 * 1000);
            remember(true);
            return blob;
        });
    }

    /**
     * The one thing to say once the ZIP is in Downloads — short, because it is read in a hurry.
     * opts: { zipName, chosen, favourite, notes (bool), missing, picked }
     */
    function zipDone(opts) {
        var said = [];
        if (opts.chosen) { said.push(opts.chosen + ' chosen'); }
        if (opts.favourite) { said.push(opts.favourite + ' favourite'); }
        var total = (opts.chosen || 0) + (opts.favourite || 0);
        var html =
            '<div style="font-size:16px;">' + said.join(' + ') + ' photo' + (total === 1 ? '' : 's') +
                (opts.notes ? ' + Client-Notes.csv' : '') + '</div>' +
            '<div class="text-muted mt-1" style="font-size:12px;word-break:break-all;">' + escapeHtml(opts.zipName) + '</div>' +
            /*
             * The main button makes its "_selected" folder INSIDE the folder that was chosen. A ZIP
             * can only arrive through a download, so the one rule that gives the same result in the
             * same place: put the ZIP inside that same folder, then Extract All there. (With Chrome
             * set to "Ask where to save each file", that folder can simply be chosen in Save As.)
             */
            '<ol class="text-start mt-3 mb-0 ps-4" style="font-size:14px;line-height:1.6;">' +
                '<li>Put the ZIP <b>inside the folder &ldquo;' + escapeHtml(opts.picked) + '&rdquo;</b> &mdash; move it there from ' +
                    'Downloads, or choose that folder if Chrome asked where to save.</li>' +
                '<li>Right-click it &rarr; <b>Extract All</b> &rarr; <b>Extract</b>.</li>' +
            '</ol>' +
            '<div class="text-muted mt-2" style="font-size:12px;">You get &ldquo;' + escapeHtml(opts.picked) + '\\' +
                escapeHtml(String(opts.zipName).replace(/\.zip$/i, '')) + '&rdquo; &mdash; the same as Option 1 makes.</div>' +
            (opts.missing > 0
                ? '<div class="mt-3 text-warning" style="font-size:13px;">' + opts.missing + ' chosen photo' +
                  (opts.missing === 1 ? ' was' : 's were') + ' not found in &ldquo;' + escapeHtml(opts.picked) + '&rdquo;.</div>'
                : '');
        if (window.Swal) {
            window.Swal.fire({ icon: 'success', title: 'ZIP ready in Downloads', html: html });
        } else {
            window.alert('ZIP ready in Downloads: ' + opts.zipName + '\nRight-click it, then Extract All.');
        }
    }

    /*
     * A folder dragged in from File Explorer.
     *
     * The other way in, Chrome's folder chooser, titles its window "Select Folder to Upload",
     * labels its button "Upload", and then asks "Upload 320 files to this site? Only do this
     * if you trust the site" with Cancel highlighted. Nothing is uploaded, but nobody believes
     * that after reading it three times. A dropped folder raises none of it: no window, no
     * question. It is read here through the old Entries API (not the File System Access API
     * that fails on some computers), two levels deep — the folder, and the folders in it —
     * which is all either button ever looks at. Each File is given the webkitRelativePath the
     * chooser would have given it, so one piece of page code handles both.
     */
    function readEntries(dir) {
        return new Promise(function (resolve, reject) {
            var reader = dir.createReader();
            var all = [];
            (function more() {
                reader.readEntries(function (batch) {
                    if (!batch.length) { resolve(all); return; }
                    all = all.concat(Array.prototype.slice.call(batch));
                    more();
                }, reject);
            })();
        });
    }

    function fileOf(entry, path) {
        return new Promise(function (resolve, reject) {
            entry.file(function (f) {
                try { Object.defineProperty(f, 'webkitRelativePath', { value: path }); } catch (e) { /* read-only: keep name */ }
                resolve(f);
            }, reject);
        });
    }

    /** Resolves { files } or { problem: 'not-a-folder' | 'several' }. `entries` must be taken during the drop event. */
    function readDroppedFolder(entries) {
        var dirs = entries.filter(function (e) { return e && e.isDirectory; });
        if (!dirs.length) { return Promise.resolve({ problem: 'not-a-folder' }); }
        if (entries.length > 1) { return Promise.resolve({ problem: 'several' }); }
        var root = dirs[0];
        var files = [];
        return readEntries(root).then(function (top) {
            return Promise.all(top.map(function (e) {
                if (e.isFile) {
                    return fileOf(e, root.name + '/' + e.name).then(function (f) { files.push(f); });
                }
                if (e.isDirectory) {
                    return readEntries(e).then(function (inner) {
                        return Promise.all(inner.filter(function (x) { return x.isFile; }).map(function (x) {
                            return fileOf(x, root.name + '/' + e.name + '/' + x.name).then(function (f) { files.push(f); });
                        }));
                    });
                }
                return null;
            }));
        }).then(function () { return { files: files }; });
    }

    /*
     * A folder that behaves like the one showDirectoryPicker hands back, for the two other
     * ways a folder can reach the page: Chrome's older chooser (a flat list of files, each
     * carrying its path) and a folder dragged in from File Explorer.
     *
     * Upload code written for the picker walks a folder with `for await (e of dir.values())`,
     * reads e.kind and e.name, opens files with e.getFile() and folders by walking them the
     * same way. These objects answer exactly that and nothing more (they are read-only), so
     * that code runs unchanged whichever way the folder came in — the same folder rules, the
     * same file filters, the same folder names.
     *
     * Two details are matched on purpose:
     *  - getFile() gives a plain File (name, type, date) without the chooser's
     *    webkitRelativePath, which is what the picker's own getFile() gives.
     *  - A folder's contents come in the order Windows lists them on an NTFS drive — by name,
     *    ignoring case — which is the order the picker gives. It matters for one thing: when a
     *    folder of folders is chosen, the event's folders are created in that order. A dragged
     *    folder is read in Chrome's own listing order, which is the picker's.
     */
    function nameKey(s) {
        var out = '';
        for (var i = 0; i < s.length; i++) {
            var c = s.charAt(i), u = c.toUpperCase();
            out += u.length === 1 ? u : c;   // NTFS uppercases one character at a time
        }
        return out;
    }

    function byName(a, b) {
        var x = nameKey(a.name), y = nameKey(b.name);
        return x < y ? -1 : (x > y ? 1 : 0);
    }

    // Some browsers leave a chosen folder's files untyped. The upload only takes a photo whose
    // type says image, so the type is filled from the extension exactly as Chrome would fill it.
    // A file that already has a type keeps it.
    var TYPE_BY_EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
                        mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' };

    function plainFile(f) {
        var type = f.type || TYPE_BY_EXT[String(f.name).split('.').pop().toLowerCase()] || '';
        return new File([f], f.name, { type: type, lastModified: f.lastModified });
    }

    function listing(list) {
        var i = 0;
        var it = {
            next: function () {
                return Promise.resolve(i < list.length ? { value: list[i++], done: false } : { value: undefined, done: true });
            }
        };
        if (typeof Symbol !== 'undefined' && Symbol.asyncIterator) { it[Symbol.asyncIterator] = function () { return it; }; }
        return it;
    }

    /* node: { name, items: [node | { name, file }] } — items already in listing order. */
    function wrapNode(node) {
        return {
            kind: 'directory',
            name: node.name,
            values: function () {
                return listing(node.items.map(function (item) {
                    if (item.items) { return wrapNode(item); }
                    return { kind: 'file', name: item.name, getFile: function () { return Promise.resolve(plainFile(item.file)); } };
                }));
            }
        };
    }

    /** From the older chooser's files. Null when it gave none (an empty folder). */
    function folderFromFiles(files) {
        if (!files || !files.length) { return null; }
        var rootName = String(files[0].webkitRelativePath || files[0].name).split('/')[0];
        var root = { name: rootName, dirs: {}, items: [] };
        files.forEach(function (f) {
            var parts = String(f.webkitRelativePath || (rootName + '/' + f.name)).split('/');
            var node = root;
            for (var p = 1; p < parts.length - 1; p++) {
                if (!node.dirs[parts[p]]) {
                    node.dirs[parts[p]] = { name: parts[p], dirs: {}, items: [] };
                    node.items.push(node.dirs[parts[p]]);
                }
                node = node.dirs[parts[p]];
            }
            node.items.push({ name: f.name, file: f });
        });
        // The chooser's list is in no useful order: put every folder in Windows' order.
        (function sortAll(node) {
            node.items.sort(byName);
            node.items.forEach(function (item) { if (item.items) { sortAll(item); } });
        })(root);
        return wrapNode(root);
    }

    /**
     * From a folder dragged in (a FileSystemDirectoryEntry). Read in full straight away, in
     * Chrome's own listing order, so nothing depends on the drop still being reachable later.
     * Resolves with the folder.
     */
    function folderFromEntry(dirEntry) {
        return (function read(dir) {
            return readEntries(dir).then(function (kids) {
                return Promise.all(kids.map(function (k) {
                    if (k.isDirectory) { return read(k); }
                    if (k.isFile) {
                        return new Promise(function (resolve, reject) { k.file(resolve, reject); })
                            .then(function (f) { return { name: k.name, file: f }; });
                    }
                    return null;
                })).then(function (items) {
                    return { name: dir.name, items: items.filter(Boolean) };
                });
            });
        })(dirEntry).then(wrapNode);
    }

    function dropProblem(problem) {
        var msg = problem === 'several'
            ? 'Drag one folder only: the one with your original photos.'
            : (problem === 'not-a-folder'
                ? 'That was not a folder. Drag the folder itself (the one with your original photos), not the photos inside it.'
                : 'That folder could not be read. Try again, or use the "Select original folder" button under Option 2.');
        if (window.Swal) { window.Swal.fire('Drop a folder', msg, 'warning'); } else { window.alert(msg); }
    }

    /**
     * Every .js-picker-drop box: the whole Download From Local box takes the drop, so a folder
     * let go a little outside the dashed area still counts, and the dashed area lights up.
     * data-drop-action names the page function that is handed the files — or, with
     * data-drop-kind="folders", the dropped folders (see folderFromEntry) and how many loose
     * files were left out.
     */
    function wireDropZones() {
        Array.prototype.forEach.call(document.querySelectorAll('.js-picker-drop'), function (zone) {
            var target = zone.closest('.modal-content') || zone;
            if (target.__photonDrop) { return; }
            target.__photonDrop = true;
            var depth = 0;
            // The zone is drawn quietly; it only stands out while a folder is over it, and then
            // goes back to exactly how the page drew it.
            var restBg = zone.style.background, restBorder = zone.style.borderColor;
            var lit = function (on) {
                zone.style.background = on ? '#d3f3ee' : restBg;
                zone.style.borderColor = on ? '#13bfa6' : restBorder;
            };
            target.addEventListener('dragenter', function (e) { e.preventDefault(); depth++; lit(true); });
            target.addEventListener('dragover', function (e) {
                e.preventDefault();
                if (e.dataTransfer) { e.dataTransfer.dropEffect = 'copy'; }
            });
            target.addEventListener('dragleave', function () { depth = Math.max(0, depth - 1); if (!depth) { lit(false); } });
            target.addEventListener('drop', function (e) {
                e.preventDefault();
                e.stopPropagation();
                depth = 0;
                lit(false);
                var items = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.items) || []);
                var entries = items.filter(function (i) { return i.kind === 'file' && i.webkitGetAsEntry; })
                                   .map(function (i) { return i.webkitGetAsEntry(); });
                var action = window[zone.getAttribute('data-drop-action')];
                // Upload takes whole folders, several at once, in name order; loose files are left out.
                if (zone.getAttribute('data-drop-kind') === 'folders') {
                    var dirs = entries.filter(function (en) { return en && en.isDirectory; }).sort(byName);
                    if (!dirs.length) { dropProblem('not-a-folder'); return; }
                    Promise.all(dirs.map(folderFromEntry)).then(function (folders) {
                        if (typeof action === 'function') { action(folders, entries.length - dirs.length); }
                    }, function () { dropProblem('unreadable'); });
                    return;
                }
                readDroppedFolder(entries).then(function (r) {
                    if (r.files && typeof action === 'function') { action(r.files); } else { dropProblem(r.problem); }
                }, function () { dropProblem('unreadable'); });
            });
        });
    }

    // A folder let go anywhere else on the page while the box is open would make Chrome open it
    // in place of the dashboard. Swallow those drops instead.
    window.addEventListener('dragover', function (e) {
        if (document.querySelector('.modal.show .js-picker-drop')) { e.preventDefault(); }
    });
    window.addEventListener('drop', function (e) {
        if (document.querySelector('.modal.show .js-picker-drop')) { e.preventDefault(); }
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', wireDropZones);
    } else {
        wireDropZones();
    }

    window.PhotonPicker = {
        supported: supported,
        browserName: browserName,
        supportMessage: supportMessage,
        explain: explain,
        open: open,
        pickClassic: pickClassic,
        buildZip: buildZip,
        saveZip: saveZip,
        zipDone: zipDone,
        readDroppedFolder: readDroppedFolder,
        folderFromFiles: folderFromFiles,
        remember: remember,
        escapeHtml: escapeHtml
    };
})(window, document);
