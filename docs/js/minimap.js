/* The map: this page's own text, drawn behind it the way Fighter's map visor
 * draws any buffer.
 *
 * Three steps, the same division Fighter has (DiscoveryWritten/notes, fighter branch: fighter/notes/minimap.md):
 *
 *   write   the live document written out as source, one line per tag, text
 *           or comment line, indented by depth. Each text node remembers its
 *           line, so the part of the source on screen can be found.
 *   colour  a small lexer over those lines, as minimap.sh's fallback lexer
 *           does for any file: it only knows text, so it would map any buffer.
 *           A run of one colour is a bar; punctuation holds its columns and is
 *           not drawn.
 *   paint   bars snapped to device pixels, a row pitch of ink less a gap, one
 *           column at Fighter's cell proportion (7.8 x 15), and a band over
 *           the lines whose text is in view.
 *
 * The colours are the icon's (fighter macos/Sources/FighterIcon): tags recede
 * in grey, attribute names take the inputs' purple, values the literal teal
 * with its own tint under them, and the page's words take the accent, the one
 * thing a page exports.
 *
 * It is live: any change to the document writes and paints it again, a scroll
 * moves the band, a resize repaints. */
(function () {
  "use strict";

  var canvas = document.getElementById("minimap");
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext("2d");

  var GROUND = "#24252d";
  var INK = {
    tag: "#919090",
    attr: "#a98fb8",
    string: "#6fb7b0",
    entity: "#d98a4e",
    comment: "#59595d",
    text: "#e0607e"
  };
  var BAR_ALPHA = 0.45;   // the bars over the ground (minimap.md's constant)
  var TINT_ALPHA = 0.16;  // a string's own ink under it, the row's full height
  var BAND = "rgba(255, 255, 255, 0.07)";
  var CELL = 7.8 / 15;    // one column, as a fraction of one row
  var INDENT = 2;
  var VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;

  // ------------------------------------------------------------- write --

  function squash(s) { return s.replace(/\s+/g, " ").trim(); }

  function openTag(el) {
    var s = "<" + el.localName;
    for (var i = 0; i < el.attributes.length; i++) {
      var a = el.attributes[i];
      s += " " + a.name;
      if (a.value !== "" || a.name === "alt") s += '="' + squash(a.value).replace(/"/g, "&quot;") + '"';
    }
    return s + ">";
  }

  function write() {
    var lines = [];
    var texts = [];   // { node, line }
    function pad(d) { return new Array(d * INDENT + 1).join(" "); }

    function walk(node, depth) {
      if (node.nodeType === Node.TEXT_NODE) {
        var t = squash(node.data);
        if (t) { texts.push({ node: node, line: lines.length }); lines.push(pad(depth) + t); }
        return;
      }
      if (node.nodeType === Node.COMMENT_NODE) {
        var rows = node.data.split("\n").map(function (r) { return r.trim(); }).filter(Boolean);
        rows.forEach(function (r, i) {
          lines.push(pad(depth) + (i ? "     " : "<!-- ") + r + (i === rows.length - 1 ? " -->" : ""));
        });
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;

      var open = pad(depth) + openTag(node);
      var close = "</" + node.localName + ">";
      if (VOID.test(node.localName)) { lines.push(open); return; }

      var kids = Array.prototype.filter.call(node.childNodes, function (k) {
        return k.nodeType === Node.ELEMENT_NODE || k.nodeType === Node.COMMENT_NODE ||
          (k.nodeType === Node.TEXT_NODE && squash(k.data));
      });
      if (kids.length === 0) { lines.push(open + close); return; }
      if (kids.length === 1 && kids[0].nodeType === Node.TEXT_NODE) {
        texts.push({ node: kids[0], line: lines.length });
        lines.push(open + squash(kids[0].data) + close);
        return;
      }
      lines.push(open);
      kids.forEach(function (k) { walk(k, depth + 1); });
      lines.push(pad(depth) + close);
    }

    if (document.doctype) lines.push("<!DOCTYPE " + document.doctype.name + ">");
    walk(document.documentElement, 0);
    return { lines: lines, texts: texts };
  }

  // ------------------------------------------------------------ colour --

  // Runs of { col, len, role } for each line. Comments may span lines, so the
  // lexer carries that one state from line to line; nothing else spans.
  function colour(lines) {
    var inComment = false;
    return lines.map(function (line) {
      var runs = [];
      var i = 0, n = line.length;
      function run(col, len, role) { if (len > 0) runs.push({ col: col, len: len, role: role }); }
      function blank(c) { return c === " " || c === "\t"; }

      while (i < n) {
        if (inComment) {
          var end = line.indexOf("-->", i);
          var stop = end < 0 ? n : end + 3;
          while (i < stop && blank(line[i])) i++;
          run(i, stop - i, "comment");
          i = stop;
          if (end >= 0) inComment = false;
          continue;
        }
        var c = line[i];
        if (blank(c)) { i++; continue; }
        if (line.startsWith("<!--", i)) { inComment = true; continue; }
        if (c === "<" && /[!\/A-Za-z]/.test(line[i + 1] || "")) {
          // A tag: its name, then attribute names and quoted values, to '>'.
          i++;
          if (line[i] === "/" || line[i] === "!") i++;
          var s = i;
          while (i < n && /[\w:-]/.test(line[i])) i++;
          run(s, i - s, "tag");
          while (i < n && line[i] !== ">") {
            if (line[i] === '"' || line[i] === "'") {
              var q = line[i], e = line.indexOf(q, i + 1);
              e = e < 0 ? n : e + 1;
              run(i, e - i, "string");
              i = e;
            } else if (/[^\s=\/]/.test(line[i])) {
              s = i;
              while (i < n && /[^\s=>\/"']/.test(line[i])) i++;
              run(s, i - s, "attr");
            } else i++;
          }
          i++;
          continue;
        }
        if (c === "&") {
          var semi = line.indexOf(";", i);
          if (semi > i && semi - i < 10) { run(i, semi + 1 - i, "entity"); i = semi + 1; continue; }
        }
        // The words: one run up to the next tag, the way a run of one colour is one bar.
        s = i;
        while (i < n && line[i] !== "<" && line[i] !== "&") i++;
        var t = i;
        while (t > s && blank(line[t - 1])) t--;
        run(s, t - s, "text");
      }
      return runs;
    });
  }

  // ------------------------------------------------------------- paint --

  var source = null;   // { lines, texts, runs }

  function rebuild() {
    var w = write();
    source = { lines: w.lines, texts: w.texts, runs: colour(w.lines) };
    paint();
  }

  // The lines whose text is on screen now: [first, last], or null.
  function inView() {
    var first = -1, last = -1, h = window.innerHeight;
    var range = document.createRange();
    source.texts.forEach(function (t) {
      if (!t.node.isConnected) return;
      range.selectNodeContents(t.node);
      var r = range.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      if (r.bottom <= 0 || r.top >= h) return;
      if (first < 0 || t.line < first) first = t.line;
      if (t.line > last) last = t.line;
    });
    return first < 0 ? null : [first, last];
  }

  function paint() {
    if (!source) return;
    var dpr = window.devicePixelRatio || 1;
    var W = window.innerWidth, H = window.innerHeight;
    var cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;

    var count = source.lines.length;
    // The whole buffer in one screen, as a map is, with a row of air at each end.
    var pitch = Math.max(2, Math.min(14, H / (count + 2)));
    var col = pitch * CELL;
    var left = Math.max(pitch * 2, 12);
    var top = (H - pitch * count) / 2;

    var rowPx = Math.round(pitch * dpr);
    var gap = Math.max(1, Math.round(rowPx * 0.25));
    var ink = Math.max(1, rowPx - gap);
    function y(line) { return Math.round((top + line * pitch) * dpr); }
    function x(c) { return Math.round((left + c * col) * dpr); }

    ctx.globalAlpha = 1;
    ctx.fillStyle = GROUND;
    ctx.fillRect(0, 0, cw, ch);

    var band = inView();
    if (band) {
      ctx.fillStyle = BAND;
      ctx.fillRect(0, y(band[0]) - gap, cw, y(band[1] + 1) - y(band[0]) + gap);
    }

    source.runs.forEach(function (runs, line) {
      var y0 = y(line);
      runs.forEach(function (r) {
        var x0 = x(r.col);
        if (x0 >= cw) return;
        var x1 = Math.max(x0 + 1, x(r.col + r.len));
        if (r.role === "string") {
          ctx.globalAlpha = TINT_ALPHA;
          ctx.fillStyle = INK.string;
          ctx.fillRect(x0 - gap, y0 - gap, x1 - x0 + 2 * gap, rowPx + gap);
        }
        ctx.globalAlpha = BAR_ALPHA;
        ctx.fillStyle = INK[r.role];
        ctx.fillRect(x0, y0, x1 - x0, ink);
      });
    });
    ctx.globalAlpha = 1;
  }

  // -------------------------------------------------------------- live --

  var pending = 0;
  function soon(fn) {
    if (pending) return;
    pending = requestAnimationFrame(function () { pending = 0; fn(); });
  }
  var wanted = null;
  function want(fn) {
    // A rebuild outranks a repaint already asked for in the same frame.
    if (wanted !== rebuild) wanted = fn;
    soon(function () { var f = wanted; wanted = null; f(); });
  }

  new MutationObserver(function (records) {
    for (var i = 0; i < records.length; i++) {
      if (records[i].target !== canvas) { want(rebuild); return; }
    }
  }).observe(document.documentElement, {
    subtree: true, childList: true, attributes: true, characterData: true
  });
  window.addEventListener("scroll", function () { want(paint); }, { passive: true });
  window.addEventListener("resize", function () { want(paint); });
  window.addEventListener("load", function () { want(paint); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { want(paint); });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", rebuild);
  else rebuild();
})();
