#!/usr/bin/env python3
"""CDP interaction, layout, tooltip, modal, and smoothness verification for Dashboard v5 fixes."""
import argparse
import base64
import json
import os
import re
import socket
import statistics
import struct
import subprocess
import tempfile
import time
import urllib.request


class CDPClient:
    def __init__(self, ws_url):
        assert ws_url.startswith("ws://")
        rest = ws_url[5:]
        host_port, path = rest.split("/", 1)
        host, port = host_port.split(":")
        self.sock = socket.create_connection((host, int(port)), timeout=20)
        key = base64.b64encode(os.urandom(16)).decode()
        req = (
            f"GET /{path} HTTP/1.1\r\n"
            f"Host: {host_port}\r\n"
            f"Upgrade: websocket\r\n"
            f"Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            f"Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            buf += self.sock.recv(4096)
        self.extra = buf.split(b"\r\n\r\n", 1)[1]
        self.msg_id = 0

    def _recv_exact(self, n):
        out = bytearray()
        if self.extra:
            take = min(n, len(self.extra))
            out.extend(self.extra[:take])
            self.extra = self.extra[take:]
        while len(out) < n:
            chunk = self.sock.recv(n - len(out))
            if not chunk:
                raise EOFError("WebSocket closed")
            out.extend(chunk)
        return bytes(out)

    def _recv_frame(self):
        while True:
            b1, b2 = self._recv_exact(2)
            opcode = b1 & 0x0F
            masked = (b2 & 0x80) != 0
            length = b2 & 0x7F
            if length == 126:
                length = struct.unpack("!H", self._recv_exact(2))[0]
            elif length == 127:
                length = struct.unpack("!Q", self._recv_exact(8))[0]
            if masked:
                mask = self._recv_exact(4)
            payload = bytearray(self._recv_exact(length))
            if masked:
                for i in range(length):
                    payload[i] ^= mask[i % 4]
            if opcode == 0x8:
                raise EOFError("Close frame")
            if opcode == 0x9:
                self._send_frame(bytes(payload), opcode=0xA)
                continue
            if opcode in (0x1, 0x2):
                return payload.decode("utf-8", errors="replace")

    def _send_frame(self, data: bytes, opcode=0x1):
        mask = os.urandom(4)
        header = bytearray([0x80 | opcode])
        n = len(data)
        if n < 126:
            header.append(0x80 | n)
        elif n < 65536:
            header.append(0x80 | 126)
            header.extend(struct.pack("!H", n))
        else:
            header.append(0x80 | 127)
            header.extend(struct.pack("!Q", n))
        header.extend(mask)
        masked = bytearray(data)
        for i in range(n):
            masked[i] ^= mask[i % 4]
        self.sock.sendall(bytes(header) + bytes(masked))

    def call(self, method, params=None):
        self.msg_id += 1
        mid = self.msg_id
        msg = json.dumps({"id": mid, "method": method, "params": params or {}}).encode()
        self._send_frame(msg)
        while True:
            raw = self._recv_frame()
            obj = json.loads(raw)
            if obj.get("id") == mid:
                if "error" in obj:
                    raise RuntimeError(f"CDP error for {method}: {obj['error']}")
                return obj.get("result", {})

    def eval(self, expr):
        res = self.call(
            "Runtime.evaluate",
            {"expression": expr, "returnByValue": True, "awaitPromise": True},
        )
        if "exceptionDetails" in res:
            raise RuntimeError(f"JS exception: {res['exceptionDetails']}")
        return res.get("result", {}).get("value")

    def close(self):
        self.sock.close()


def wait_for_charts(cdp, min_charts=7, timeout=15):
    t0 = time.time()
    while time.time() - t0 < timeout:
        ready = cdp.eval(
            f"Array.from(document.querySelectorAll('*')).filter(e => e.__echarts_inst__).length >= {min_charts}"
        )
        if ready:
            time.sleep(0.7)
            return
        time.sleep(0.2)
    raise TimeoutError("Charts did not mount in time")


def set_viewport(cdp, w, h):
    cdp.call(
        "Emulation.setDeviceMetricsOverride",
        {"width": w, "height": h, "deviceScaleFactor": 1, "mobile": False},
    )
    time.sleep(0.5)


def mouse_move(cdp, x, y):
    cdp.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x, "y": y})


def mouse_click(cdp, x, y):
    cdp.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x, "y": y})
    cdp.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": x, "y": y, "button": "left", "clickCount": 1})
    cdp.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": x, "y": y, "button": "left", "clickCount": 1})


def save_shot(cdp, path):
    res = cdp.call("Page.captureScreenshot", {"format": "png"})
    with open(path, "wb") as f:
        f.write(base64.b64decode(res["data"]))


def get_perf_metrics(cdp):
    res = cdp.call("Performance.getMetrics")
    return {m["name"]: m["value"] for m in res.get("metrics", [])}


def percentile(vals, p):
    if not vals:
        return 0.0
    s = sorted(vals)
    idx = min(len(s) - 1, max(0, int(round((p / 100.0) * (len(s) - 1)))))
    return s[idx]


COLLISION_JS = r"""
(() => {
  const cards = Array.from(document.querySelectorAll('.ov-card'));
  const results = [];
  for (const card of cards) {
    const title = card.getAttribute('aria-label') || (card.querySelector('h2,h3') ? card.querySelector('h2,h3').textContent.trim() : '(untitled)');
    const containers = Array.from(card.querySelectorAll('*')).filter(el => el.__echarts_inst__);
    if (!containers.length) continue;
    let totalCollisions = 0;
    let totalLabels = 0;
    const pairs = [];
    for (const c of containers) {
      const zr = c.__echarts_inst__.getZr();
      const list = zr.storage.getDisplayList(true, true);
      const rects = [];
      for (const item of list) {
        if (!item || item.invisible || item.ignore) continue;
        // Skip parent Text wrapper when it delegates rendering to child TSpan items
        if (item.type === 'text' && Array.isArray(item._children) && item._children.length > 0) continue;
        const txt = item.style && item.style.text;
        if (!txt || !String(txt).trim()) continue;
        if (typeof item.getBoundingRect !== 'function') continue;
        const br = item.getBoundingRect();
        if (!br || br.width <= 0 || br.height <= 0) continue;
        const m = (typeof item.getComputedTransform === 'function' ? item.getComputedTransform() : null) || item.transform || [1, 0, 0, 1, 0, 0];
        const pts = [
          [br.x, br.y],
          [br.x + br.width, br.y],
          [br.x, br.y + br.height],
          [br.x + br.width, br.y + br.height],
        ].map(([x, y]) => [m[0]*x + m[2]*y + m[4], m[1]*x + m[3]*y + m[5]]);
        const xs = pts.map(p => p[0]);
        const ys = pts.map(p => p[1]);
        rects.push({ text: String(txt).trim(), x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) });
      }
      totalLabels += rects.length;
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i], b = rects[j];
          const ox = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
          const oy = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
          if (ox > 1.0 && oy > 1.0) {
            totalCollisions++;
            pairs.push(`${a.text} <-> ${b.text}`);
          }
        }
      }
    }
    results.push({ title, labels: totalLabels, collisions: totalCollisions, pairs });
  }
  return results;
})()
"""


def check_tooltip(cdp, label, pt_js, expected_re):
    pt = cdp.eval(pt_js)
    mouse_move(cdp, pt["x"], pt["y"])
    time.sleep(0.35)
    info = cdp.eval(f"""(() => {{
      const tts = Array.from(document.body.children).filter(d => d.tagName === 'DIV' && d.style && d.style.position === 'absolute' && d.style.pointerEvents === 'none' && d.style.display !== 'none' && /{expected_re}/i.test(d.textContent));
      const tt = tts[tts.length - 1];
      if (!tt) return {{ found: false }};
      const r = tt.getBoundingClientRect();
      const cx = Math.max(0, Math.min(window.innerWidth - 1, r.left + r.width / 2));
      const cy = Math.max(0, Math.min(window.innerHeight - 1, r.top + r.height / 2));
      const origPE = tt.style.pointerEvents;
      tt.style.pointerEvents = 'auto';
      const elAt = document.elementFromPoint(cx, cy);
      tt.style.pointerEvents = origPE;
      return {{
        found: true,
        isBody: tt.parentElement === document.body,
        pointerEvents: origPE,
        insideViewport: r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight,
        rect: {{ left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }},
        elAtCenterIsTooltipOrChild: elAt ? (elAt === tt || tt.contains(elAt)) : false,
        text: tt.textContent.trim().slice(0, 80),
      }};
    }})()""")
    assert info["found"], f"Tooltip not found for {label}"
    assert info["isBody"], f"Tooltip parent not body for {label}: {info}"
    assert info["pointerEvents"] == "none", f"Tooltip pointerEvents not none: {info}"
    assert info["insideViewport"], f"Tooltip outside viewport for {label}: {info}"
    assert info["elAtCenterIsTooltipOrChild"], f"Tooltip obscured by another element: {info}"
    print(f"  tooltip[{label}]: {json.dumps(info)}")


def profile_sidebar(cdp, w, h, runs=5):
    set_viewport(cdp, w, h)
    cdp.eval("localStorage.removeItem('refugee_dashboard_sidebar_pinned')")
    cdp.call("Page.reload", {"ignoreCache": True})
    wait_for_charts(cdp)
    mouse_move(cdp, 600, 200)
    time.sleep(0.4)
    cdp.eval(r"""(() => {
      window.__resizeCount = 0;
      for (const el of Array.from(document.querySelectorAll('*')).filter(e => e.__echarts_inst__)) {
        const inst = el.__echarts_inst__;
        if (!inst.__origResize) {
          inst.__origResize = inst.resize.bind(inst);
          inst.resize = function(...args) { window.__resizeCount++; return inst.__origResize(...args); };
        }
      }
    })()""")
    open_runs, close_runs = [], []
    for _ in range(runs):
        cdp.eval("""(() => {
          window.__resizeCount = 0; window.__rafLog = []; window.__rafRunning = true; window.__t0 = performance.now();
          function tick(now) {
            const sb = document.querySelector('.ov-sidebar');
            window.__rafLog.push({ t: now - window.__t0, w: sb ? sb.getBoundingClientRect().width : 0 });
            if (window.__rafRunning) requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        })()""")
        m0 = get_perf_metrics(cdp)
        mouse_move(cdp, 32, 200)
        time.sleep(0.4)
        m1 = get_perf_metrics(cdp)
        r = cdp.eval("""(() => {
          window.__rafRunning = false;
          const log = window.__rafLog, dts = [];
          for (let i = 1; i < log.length; i++) dts.push(log[i].t - log[i-1].t);
          const hit = log.find(x => Math.round(x.w) >= 280);
          return { reachedMs: hit ? hit.t : null, frames: dts.length, dts, over32: dts.filter(d => d > 32).length, resizeCalls: window.__resizeCount };
        })()""")
        r["layoutDelta"] = m1.get("LayoutCount", 0) - m0.get("LayoutCount", 0)
        open_runs.append(r)

        cdp.eval("""(() => {
          window.__resizeCount = 0; window.__rafLog = []; window.__rafRunning = true; window.__t0 = performance.now();
          function tick(now) {
            const sb = document.querySelector('.ov-sidebar');
            window.__rafLog.push({ t: now - window.__t0, w: sb ? sb.getBoundingClientRect().width : 0 });
            if (window.__rafRunning) requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        })()""")
        m0 = get_perf_metrics(cdp)
        mouse_move(cdp, 600, 200)
        time.sleep(0.45)
        m1 = get_perf_metrics(cdp)
        r2 = cdp.eval("""(() => {
          window.__rafRunning = false;
          const log = window.__rafLog, dts = [];
          for (let i = 1; i < log.length; i++) dts.push(log[i].t - log[i-1].t);
          const hit = log.find(x => Math.round(x.w) <= 64);
          return { reachedMs: hit ? hit.t : null, frames: dts.length, dts, over32: dts.filter(d => d > 32).length, resizeCalls: window.__resizeCount };
        })()""")
        r2["layoutDelta"] = m1.get("LayoutCount", 0) - m0.get("LayoutCount", 0)
        close_runs.append(r2)

    def summarize(label, arr):
        all_dts = [d for x in arr for d in x["dts"]]
        reached = [x["reachedMs"] for x in arr if x["reachedMs"] is not None]
        return {
            "transition": label,
            "viewport": f"{w}x{h}",
            "avg_reached_ms": round(statistics.mean(reached), 1) if reached else None,
            "avg_frames": round(statistics.mean([x["frames"] for x in arr]), 1),
            "p50_frame_ms": round(percentile(all_dts, 50), 2),
            "p95_frame_ms": round(percentile(all_dts, 95), 2),
            "max_frame_ms": round(max(all_dts), 2) if all_dts else 0,
            "avg_over32": round(statistics.mean([x["over32"] for x in arr]), 2),
            "avg_layout_count": round(statistics.mean([x["layoutDelta"] for x in arr]), 1),
            "avg_resize_calls": round(statistics.mean([x["resizeCalls"] for x in arr]), 1),
        }

    return summarize("rail->open", open_runs), summarize("open->rail", close_runs)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("url")
    ap.add_argument("--out-dir", default=os.path.expanduser("~/Downloads/dashboard-review"))
    ap.add_argument("--prefix", default="v5fix-after")
    args = ap.parse_args()
    os.makedirs(args.out_dir, exist_ok=True)

    port = 19224
    tmpdir = tempfile.mkdtemp(prefix="cdp_v5fix_")
    chrome = subprocess.Popen(
        [
            "google-chrome", "--headless", "--no-sandbox", "--disable-gpu",
            f"--remote-debugging-port={port}", f"--user-data-dir={tmpdir}",
            "--window-size=1848,930", "about:blank",
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        ws_url = None
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        for _ in range(40):
            try:
                with opener.open(f"http://127.0.0.1:{port}/json/list") as r:
                    for p in json.loads(r.read().decode()):
                        if p.get("type") == "page":
                            ws_url = p["webSocketDebuggerUrl"]
                            break
                if ws_url:
                    break
            except Exception:
                time.sleep(0.2)
        if not ws_url:
            raise RuntimeError("Could not connect to Chrome CDP")

        cdp = CDPClient(ws_url)
        cdp.call("Page.enable")
        cdp.call("Runtime.enable")
        cdp.call("Performance.enable")

        set_viewport(cdp, 1848, 930)
        cdp.call("Page.navigate", {"url": args.url})
        wait_for_charts(cdp)
        cdp.eval("localStorage.removeItem('refugee_dashboard_sidebar_pinned')")
        cdp.call("Page.reload", {"ignoreCache": True})
        wait_for_charts(cdp)

        # 1. Sidebar pin & unpin test (Bug 1)
        mouse_move(cdp, 600, 200)
        time.sleep(0.3)
        w0 = cdp.eval("Math.round(document.querySelector('.ov-sidebar').getBoundingClientRect().width)")
        mouse_move(cdp, 32, 200)
        time.sleep(0.35)
        w_hover = cdp.eval("Math.round(document.querySelector('.ov-sidebar').getBoundingClientRect().width)")
        pin_xy = cdp.eval("(() => { const r = document.querySelector('.ov-pin-btn').getBoundingClientRect(); return {x: r.left+r.width/2, y: r.top+r.height/2}; })()")
        mouse_click(cdp, pin_xy["x"], pin_xy["y"])
        time.sleep(0.25)
        w_pin1 = cdp.eval("Math.round(document.querySelector('.ov-sidebar').getBoundingClientRect().width)")
        pin_xy2 = cdp.eval("(() => { const r = document.querySelector('.ov-pin-btn').getBoundingClientRect(); return {x: r.left+r.width/2, y: r.top+r.height/2}; })()")
        mouse_click(cdp, pin_xy2["x"], pin_xy2["y"])
        time.sleep(0.35)
        w_unpin_still_over = cdp.eval("Math.round(document.querySelector('.ov-sidebar').getBoundingClientRect().width)")
        mouse_move(cdp, 600, 200)
        time.sleep(0.25)
        mouse_move(cdp, 32, 200)
        time.sleep(0.35)
        w_rehover = cdp.eval("Math.round(document.querySelector('.ov-sidebar').getBoundingClientRect().width)")
        mouse_move(cdp, 600, 200)
        time.sleep(0.35)
        print("BUG 1 AFTER:", json.dumps({
            "initial": w0, "hover": w_hover, "pin": w_pin1,
            "second_click_pointer_still_over": w_unpin_still_over, "rehover": w_rehover
        }))
        assert w0 == 64 and w_hover == 280 and w_pin1 == 280 and w_unpin_still_over == 64 and w_rehover == 280

        # 2. Viewport checks (rail & pinned) + collisions + DOM clipping + screenshots
        for (w, h) in [(1848, 930), (1440, 800)]:
            set_viewport(cdp, w, h)
            for state in ["rail", "pinned"]:
                if state == "pinned":
                    cdp.eval("document.querySelector('.ov-pin-btn').click()")
                    time.sleep(0.35)
                lay = cdp.eval("""(() => ({
                  innerWidth: window.innerWidth, innerHeight: window.innerHeight,
                  scrollHeight: document.documentElement.scrollHeight,
                  sidebarW: Math.round(document.querySelector('.ov-sidebar').getBoundingClientRect().width)
                }))()""")
                cols = cdp.eval(COLLISION_JS)
                clipped = cdp.eval("""(() => {
                  return Array.from(document.querySelectorAll('.ov-card-head h3, .ov-kpi-label, .ov-map-section-label'))
                    .filter(el => el.scrollWidth > el.clientWidth + 1)
                    .map(el => el.textContent.trim());
                })()""")
                ug_style = cdp.eval("""(() => {
                  const s = getComputedStyle(document.querySelector('.ov-map-section-label'));
                  return { fontSize: s.fontSize, fontWeight: s.fontWeight, color: s.color };
                })()""")
                footer = cdp.eval("document.querySelector('.ov-footer').textContent.trim()")
                print(f"VIEWPORT {w}x{h} {state}: {json.dumps(lay)} clipped={clipped} ugandaMap={ug_style}")
                assert lay["scrollHeight"] == lay["innerHeight"]
                assert not clipped, f"Clipped texts: {clipped}"
                assert "(<5)" not in footer, f"Unexpected (<5) in footer: {footer}"
                for c in cols:
                    assert c["collisions"] == 0, f"Collision in {c['title']}: {c['pairs']}"
                save_shot(cdp, os.path.join(args.out_dir, f"{args.prefix}-{w}x{h}-{state}.png"))

                # Expanded panels check (Legal + Map + all 7 screenshots at 1848x930)
                if state == "rail":
                    panels = [
                        ("legal", '[aria-label="Expand Legal Status"]'),
                        ("age", '[aria-label="Expand Age Distribution"]'),
                        ("insights", '[aria-label="Expand Registry insights"]'),
                        ("household", '[aria-label="Expand Household Composition"]'),
                        ("origin", '[aria-label="Expand Country of Origin"]'),
                        ("gender", '[aria-label="Expand Gender & age"]'),
                        ("map", '[aria-label="Expand Refugees by District"]'),
                    ]
                    for pname, sel in panels:
                        cdp.eval(f"document.querySelector({json.dumps(sel)}).click()")
                        time.sleep(0.45)
                        minfo = cdp.eval("""(() => {
                          const bd = document.querySelector('.ov-modal-backdrop').getBoundingClientRect();
                          const mc = document.querySelector('.ov-modal-card').getBoundingClientRect();
                          const h3 = document.querySelector('.ov-modal-head h3');
                          const h3r = h3.getBoundingClientRect();
                          const isMap = document.querySelector('.ov-modal-card').classList.contains('is-map');
                          const out = {
                            w: Math.round(mc.width), h: Math.round(mc.height),
                            wShare: +(mc.width / window.innerWidth).toFixed(3),
                            hShare: +(mc.height / window.innerHeight).toFixed(3),
                            cxOffset: Math.round(Math.abs((mc.left + mc.right)/2 - window.innerWidth/2)),
                            cyOffset: Math.round(Math.abs((mc.top + mc.bottom)/2 - window.innerHeight/2)),
                            backdropFull: Math.round(bd.width) === window.innerWidth && Math.round(bd.height) === window.innerHeight,
                            titleClipped: h3.scrollWidth > h3.clientWidth + 1 || h3r.left < mc.left,
                          };
                          if (!isMap) {
                            const ch = document.querySelector('.ov-modal-chart-full').getBoundingClientRect();
                            const tb = document.querySelector('.ov-modal-table').getBoundingClientRect();
                            out.tableUnderChart = tb.top >= ch.bottom - 1;
                            out.tableWidthDiff = Math.round(Math.abs(tb.width - ch.width));
                          } else {
                            const mp = document.querySelector('.ov-modal-map-canvas').getBoundingClientRect();
                            const lg = document.querySelector('.ov-modal-map-right').getBoundingClientRect();
                            const tb = document.querySelector('.ov-modal-table').getBoundingClientRect();
                            const lgText = document.querySelector('.ov-modal-map-right .ov-map-legend').textContent;
                            out.legendRightOfMap = mp.right <= lg.left + 1;
                            out.tableUnderMap = tb.top >= mp.bottom - 1;
                            out.legendHasDigits = /\\d/.test(lgText);
                          }
                          return out;
                        })()""")
                        assert minfo["cxOffset"] <= 2 and minfo["cyOffset"] <= 2, f"Modal not centred: {minfo}"
                        assert minfo["backdropFull"], f"Backdrop not full: {minfo}"
                        assert not minfo["titleClipped"], f"Modal title clipped: {minfo}"
                        if pname != "map":
                            assert minfo["tableUnderChart"], f"Table not under chart: {minfo}"
                            assert minfo["tableWidthDiff"] <= 2, f"Table width mismatch: {minfo}"
                        else:
                            assert minfo["legendRightOfMap"], f"Legend not right of map: {minfo}"
                            assert minfo["tableUnderMap"], f"Map table not under map: {minfo}"
                            assert not minfo["legendHasDigits"], f"Expanded map legend has digits: {minfo}"
                        if w in (1848, 1440):
                            save_shot(cdp, os.path.join(args.out_dir, f"v5fix-expanded-{pname}-{w}x{h}.png"))
                        cdp.eval("document.querySelector('.ov-modal-card .ov-expand-btn').click()")
                        time.sleep(0.25)

                if state == "pinned":
                    cdp.eval("document.querySelector('.ov-pin-btn').click()")
                    time.sleep(0.35)

        # 3. Tooltips (Bug 2 & Bug 4) at 1848x930
        set_viewport(cdp, 1848, 930)
        print("BUG 2 & 4 TOOLTIPS:")
        check_tooltip(cdp, "household_bar", """(() => {
          const c = document.querySelector('[aria-label="Household Composition"] canvas');
          const r = c.getBoundingClientRect();
          return { x: r.left + r.width * 0.88, y: r.top + r.height * 0.55 };
        })()""", "Size 6\\+:")
        check_tooltip(cdp, "origin_radar", """(() => {
          const c = document.querySelector('[aria-label="Country of Origin"] canvas');
          const r = c.getBoundingClientRect();
          return { x: r.left + r.width * 0.52, y: r.top + r.height * 0.52 };
        })()""", "Other origins:")
        check_tooltip(cdp, "map_mukono", """(() => {
          const box = Array.from(document.querySelectorAll('.ov-map-panel *')).find(e => e.__echarts_inst__);
          const px = box.__echarts_inst__.convertToPixel({ seriesIndex: 0 }, [32.75, 0.35]);
          const r = box.getBoundingClientRect();
          return { x: r.left + px[0], y: r.top + px[1] };
        })()""", "Mukono: 1")
        mouse_move(cdp, 600, 200)

        # 4. Sidebar smoothness AFTER
        print("SIDEBAR SMOOTHNESS AFTER:")
        for (w, h) in [(1848, 930), (1440, 800)]:
            o, c = profile_sidebar(cdp, w, h, runs=5)
            print(" ", json.dumps(o))
            print(" ", json.dumps(c))

        cdp.close()
    finally:
        chrome.terminate()
        chrome.wait(timeout=5)
        subprocess.run(["rm", "-rf", tmpdir], check=False)


if __name__ == "__main__":
    main()
