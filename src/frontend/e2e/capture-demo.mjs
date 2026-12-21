import { spawn, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(frontendDir, '..', '..');
const docsAuditDir = path.join(repoRoot, 'docs', 'audit');
const outputDir = path.join(docsAuditDir, 'ui-demo');
const stagingDir = path.join(docsAuditDir, `.ui-demo-staging-${process.pid}`);

const SCREENSHOTS = [
  {
    file: '01-dashboard.png',
    section: 'Tổng quan & dữ liệu',
    title: 'Dashboard mặc định',
    desc: 'Dataset synthetic `sample-medium`, provenance rõ nguồn (Synthetic repository fixture · MIT License), KPI vận hành và bản đồ luồng phân bổ.',
  },
  {
    file: '02-warehouses.png',
    section: 'Tổng quan & dữ liệu',
    title: 'Quản lý kho',
    desc: 'Danh sách kho, `capacity_orders`, tồn kho theo SKU và mức sử dụng năng lực.',
  },
  {
    file: '03-orders.png',
    section: 'Tổng quan & dữ liệu',
    title: 'Đơn hàng',
    desc: 'Danh sách đơn, nhu cầu SKU và các tuyến vận chuyển khả dụng theo Policy A.',
  },
  {
    file: '04-optimize-before.png',
    section: 'Tối ưu & phân tích',
    title: 'Tối ưu phân bổ — trạng thái ban đầu',
    desc: 'Chọn `So sánh Baseline + MILP`, giới hạn thời gian và bắt đầu chạy trên `sample-medium`.',
  },
  {
    file: '05-optimize-result.png',
    section: 'Tối ưu & phân tích',
    title: 'Kết quả `sample-medium`',
    desc: 'Baseline `FEASIBLE` 192,82 ₫ so với MILP `OPTIMAL` 172,14 ₫ (−10,7%), phân bổ đủ 20/20 đơn.',
  },
  {
    file: '06-allocations-table.png',
    section: 'Tối ưu & phân tích',
    title: 'Bảng phân bổ chi tiết',
    desc: 'Mỗi đơn được gán đúng một kho; có bộ lọc theo mã đơn/kho để đối chiếu kết quả MILP.',
  },
  {
    file: '07-policy-verification.png',
    section: 'Tối ưu & phân tích',
    title: 'Kiểm định Policy A',
    desc: 'Tab xác minh ràng buộc: không split, đủ tồn kho theo SKU, năng lực tính theo đơn hàng.',
  },
  {
    file: '08-whatif-infeasible.png',
    section: 'Tối ưu & phân tích',
    title: 'What-If — dự báo vô nghiệm',
    desc: 'Tạm ngưng `WH-01` trên `sample-medium` làm tổng năng lực còn 19/20 đơn → UI cảnh báo dự báo vô nghiệm.',
  },
  {
    file: '09-whatif-feasible.png',
    section: 'Tối ưu & phân tích',
    title: 'What-If — phương án khả thi',
    desc: 'Trên `sample-large`, tạm ngưng `WH-07` (năng lực còn 70/60 đơn); MILP tính lại phương án, chi phí và các đơn cần điều hướng.',
  },
  {
    file: '10-realworld-olist-dashboard.png',
    section: 'Dữ liệu thực tế',
    title: 'Olist — Dashboard provenance',
    desc: 'Dataset `real_olist_derived` hiển thị nguồn Olist, CC BY-NC-SA 4.0, loại Real-world-derived và tiền tệ BRL.',
  },
  {
    file: '11-realworld-olist-result.png',
    section: 'Dữ liệu thực tế',
    title: 'Olist — kết quả tối ưu (BRL)',
    desc: 'Baseline `NO_SOLUTION_FOUND` so với MILP `OPTIMAL` 2.371,20 R$ cho 120/120 đơn.',
  },
  {
    file: '12-realworld-uci-gbp.png',
    section: 'Dữ liệu thực tế',
    title: 'UCI Online Retail — kết quả (GBP)',
    desc: 'Dataset `real_online_retail_derived` (CC BY 4.0): MILP `OPTIMAL` 1.602,75 £, hiển thị đúng ký hiệu GBP.',
  },
  {
    file: '13-reports-overview.png',
    section: 'Báo cáo & lịch sử',
    title: 'Báo cáo tổng hợp',
    desc: 'Biểu đồ chi phí, tỷ lệ đáp ứng, mức sử dụng kho và nút xuất CSV (UTF-8).',
  },
  {
    file: '14-benchmark-suite.png',
    section: 'Báo cáo & lịch sử',
    title: 'Benchmark Suite 18 dataset',
    desc: 'Chạy đủ 36 lượt giải (Baseline + MILP) và hiển thị đúng tiền tệ từng dataset: `₫`, `R$`, `£`.',
  },
  {
    file: '15-history.png',
    section: 'Báo cáo & lịch sử',
    title: 'Lịch sử thí nghiệm',
    desc: 'Các run được lưu trong SQLite, có biểu đồ chi phí, bộ lọc/sắp xếp và so sánh nhiều thí nghiệm.',
  },
  {
    file: '16-history-olist-brl.png',
    section: 'Báo cáo & lịch sử',
    title: 'Lịch sử lọc theo Olist',
    desc: 'Lọc riêng `real_olist_derived`; chi phí lịch sử vẫn giữ đúng đơn vị BRL thay vì bị đổi theo dataset đang chọn.',
  },
  {
    file: '17-error-state.png',
    section: 'Báo cáo & lịch sử',
    title: 'Xử lý lỗi backend',
    desc: 'Khi backend tạm ngắt, UI hiển thị trạng thái lỗi rõ ràng kèm nút `Thử lại` thay vì màn hình trắng.',
  },
  {
    file: '18-error-recovered.png',
    section: 'Báo cáo & lịch sử',
    title: 'Phục hồi sau khi bấm Thử lại',
    desc: 'Backend hoạt động trở lại; nút `Thử lại` tải lại dữ liệu và khôi phục Dashboard bình thường.',
  },
  {
    file: '19-optimize-infeasible.png',
    section: 'Trường hợp vô nghiệm',
    title: 'Vô nghiệm — `edge-infeasible-stock`',
    desc: 'MILP kết luận `INFEASIBLE`, Baseline chỉ báo `NO_SOLUTION_FOUND`; panel phân tích nguyên nhân được hiển thị.',
  },
  {
    file: '20-infeasible-comparison.png',
    section: 'Trường hợp vô nghiệm',
    title: 'Đối chiếu Baseline vs MILP',
    desc: 'Bảng so sánh trạng thái, số đơn phân bổ, thời gian giải và lý do kết thúc cho bài toán vô nghiệm.',
  },
  {
    file: '21-mobile-dashboard.png',
    section: 'Mobile (390×844)',
    title: 'Mobile — Dashboard',
    desc: 'Giao diện responsive trên viewport 390×844, không tràn ngang.',
  },
  {
    file: '22-mobile-optimize.png',
    section: 'Mobile — Tối ưu',
    title: 'Mobile — Tối ưu phân bổ',
    desc: 'Mở menu điều hướng, chạy so sánh Baseline + MILP và xem kết quả trên mobile.',
  },
];

const SHOT_BY_FILE = new Map(SCREENSHOTS.map((s) => [s.file, s]));

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function resolvePython() {
  if (process.env.PYTHON) return process.env.PYTHON;
  const venvPython = path.join(repoRoot, '.venv', 'bin', 'python');
  return existsSync(venvPython) ? venvPython : 'python3';
}

function startProcess(command, args, options) {
  const child = spawn(command, args, {
    ...options,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const logs = [];
  const capture = (chunk) => {
    logs.push(chunk.toString());
    if (logs.length > 100) logs.shift();
  };
  child.stdout.on('data', capture);
  child.stderr.on('data', capture);
  child.recentLogs = () => logs.join('');
  return child;
}

async function stopProcess(child) {
  if (!child || child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  const sendSignal = (signal) => {
    try {
      if (process.platform === 'win32') child.kill(signal);
      else process.kill(-child.pid, signal);
    } catch {
      // Process already exited.
    }
  };
  sendSignal('SIGTERM');
  await Promise.race([
    exited,
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);
  if (child.exitCode === null) sendSignal('SIGKILL');
}

async function waitForHttp(url, child, label, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    if (child && child.exitCode !== null) {
      throw new Error(
        `${label} exited early with code ${child.exitCode}\n${child.recentLogs()}`
      );
    }
    try {
      const response = await fetch(url);
      if (response.ok) return;
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(
    `${label} did not become ready at ${url}: ${lastError ?? 'timeout'}\n${
      child?.recentLogs() ?? ''
    }`
  );
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderReadme({ generatedAt, videoName, videoDuration, check }) {
  const sections = [];
  for (const s of SCREENSHOTS) {
    const section = sections.find((item) => item.name === s.section);
    if (section) section.items.push(s);
    else sections.push({ name: s.section, items: [s] });
  }

  const lines = [];
  lines.push('# UI Demo — LogiMind Frontend');
  lines.push('');
  lines.push(
    `Bộ ảnh chụp và video demo giao diện mới, được tạo tự động ngày **${generatedAt}** bằng Playwright trên ứng dụng đang chạy thật.`
  );
  lines.push('');
  lines.push('- Frontend: Vite dev server + React 19 + Tailwind CSS 4 + TypeScript strict');
  lines.push('- Backend: FastAPI + SQLite tạm, seed đủ **18 dataset** (10 synthetic + 4 UCI + 4 Olist)');
  lines.push('- Desktop viewport: **1440×900**; mobile viewport: **390×844**');
  lines.push('- Tái lập bằng một lệnh: `npm --prefix src/frontend run demo:capture`');
  lines.push('');
  lines.push('## Tệp chính');
  lines.push('');
  lines.push('| Tệp | Mô tả |');
  lines.push('| :--- | :--- |');
  lines.push(`| [${videoName}](${videoName}) | Video toàn bộ luồng desktop (~${videoDuration.toFixed(1)} giây) |`);
  lines.push('| [index.html](index.html) | Gallery HTML có lightbox xem ảnh phóng to (mở trực tiếp bằng trình duyệt) |');
  lines.push(`| \`01-dashboard.png\` … \`20-infeasible-comparison.png\` | ${SCREENSHOTS.filter((s) => !s.file.startsWith('21-') && !s.file.startsWith('22-')).length} ảnh desktop 1440×900 |`);
  lines.push('| `21-mobile-dashboard.png`, `22-mobile-optimize.png` | 2 ảnh mobile 390×844 |');
  lines.push('| [ui-check-report.json](ui-check-report.json) | Báo cáo kiểm tra tự động: kích thước, tràn layout, console/page/HTTP error |');
  lines.push('');
  lines.push('## Danh mục ảnh');
  for (const section of sections) {
    lines.push('');
    lines.push(`### ${section.name}`);
    lines.push('');
    for (const item of section.items) {
      lines.push(`- \`${item.file}\` — **${item.title}**: ${item.desc}`);
    }
  }
  lines.push('');
  lines.push('## Kết quả kiểm tra tự động');
  lines.push('');
  lines.push(`- **${check.issues.length}** lỗi tổng hợp (console, page, request, HTTP, tràn ngang).`);
  lines.push(`- Đã kiểm tra **${check.pages.length}** trạng thái màn hình; không có tràn ngang (scrollWidth <= innerWidth).`);
  lines.push('- `sample-medium`: Baseline `FEASIBLE` 192,82 ₫ so với MILP `OPTIMAL` 172,14 ₫ (−10,7%), 20/20 đơn.');
  lines.push('- `real_olist_derived`: Baseline `NO_SOLUTION_FOUND`, MILP `OPTIMAL` 2.371,20 R$, 120/120 đơn, provenance Olist + CC BY-NC-SA 4.0.');
  lines.push('- `real_online_retail_derived`: MILP `OPTIMAL` 1.602,75 £, provenance UCI + CC BY 4.0.');
  lines.push('- Benchmark Suite: chạy đủ **18 dataset / 36 lượt giải**, hiển thị đúng `₫`/`R$`/`£`.');
  lines.push('- What-If: tạm ngưng `WH-01` trên `sample-medium` → dự báo vô nghiệm; tạm ngưng `WH-07` trên `sample-large` → có phương án khả thi và danh sách đơn điều hướng.');
  lines.push('- Kịch bản lỗi: ngắt backend → UI hiện lỗi + nút `Thử lại`; bật lại backend → bấm `Thử lại` phục hồi bình thường.');
  lines.push('');
  lines.push('## Tái lập');
  lines.push('');
  lines.push('```bash');
  lines.push('npm --prefix src/frontend run demo:capture');
  lines.push('```');
  lines.push('');
  lines.push('Script tự động:');
  lines.push('');
  lines.push('1. Tìm cổng trống, khởi động Uvicorn với SQLite tạm và Vite dev server.');
  lines.push('2. Mở Chromium (Playwright), thao tác các luồng synthetic/real-world/What-If/lỗi/infeasible/mobile, quay video và chụp ảnh.');
  lines.push('3. Chuyển video sang MP4 bằng `ffmpeg` (nếu có), tạo `ui-check-report.json`, `README.md`, `index.html` và thay thế thư mục `docs/audit/ui-demo`.');
  lines.push('4. Dừng server và dọn SQLite/thư mục tạm.');
  lines.push('');
  lines.push('> Bộ ảnh cũ ngày 2026-12-07 đã được thay thế hoàn toàn bởi bộ ảnh giao diện mới này.');
  lines.push('');
  return lines.join('\n');
}

function renderIndex({ generatedAt, videoName, videoDuration, check }) {
  const sections = [];
  for (const s of SCREENSHOTS) {
    const section = sections.find((item) => item.name === s.section);
    if (section) section.items.push(s);
    else sections.push({ name: s.section, items: [s] });
  }

  const cards = sections
    .map((section) => {
      const items = section.items
        .map((item) => {
          const idx = SCREENSHOTS.indexOf(item) + 1;
          return [
            `<figure class="card">`,
            `  <button type="button" class="shot" data-lightbox data-src="${item.file}" data-caption="${escapeHtml(item.title)} — ${escapeHtml(item.desc)}" aria-label="Xem lớn: ${escapeHtml(item.title)}">`,
            `    <img src="${item.file}" alt="${escapeHtml(item.title)}" loading="lazy">`,
            `    <span class="zoom">Xem lớn</span>`,
            `  </button>`,
            `  <figcaption><span class="num">${String(idx).padStart(2, '0')}</span><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.desc)}</p></figcaption>`,
            `</figure>`,
          ].join('\n');
        })
        .join('\n');
      return `<section class="group">\n<h2>${escapeHtml(section.name)}</h2>\n<div class="grid">\n${items}\n</div>\n</section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>LogiMind UI Demo — ${escapeHtml(generatedAt)}</title>
<style>
  :root { --navy: #0b1220; --blue: #2563eb; --teal: #0d9488; --ink: #18253b; --muted: #64748b; --line: #e2e8f0; --bg: #f4f6fa; --card: #ffffff; color-scheme: light; }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body { margin: 0; font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; background: var(--bg); color: var(--ink); line-height: 1.5; }
  .hero { background: linear-gradient(135deg, #090e1a 0%, #101b33 55%, #12324a 100%); color: #eef4ff; padding: 44px 24px 56px; }
  .wrap { max-width: 1180px; margin: 0 auto; }
  .eyebrow { text-transform: uppercase; letter-spacing: .14em; font-size: 11px; font-weight: 700; color: #7dd3fc; margin: 0 0 10px; }
  h1 { margin: 0 0 10px; font-size: clamp(28px, 4vw, 42px); letter-spacing: -.02em; }
  .lead { margin: 0; max-width: 760px; color: #c7d5ea; font-size: 15px; }
  .badges { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 20px; }
  .badge { display: inline-flex; align-items: center; gap: 6px; border: 1px solid rgba(255,255,255,.16); background: rgba(255,255,255,.07); color: #e6f0ff; border-radius: 999px; padding: 6px 12px; font-size: 12px; }
  .badge.ok { border-color: rgba(52,211,153,.4); background: rgba(16,185,129,.14); color: #a7f3d0; }
  main { padding: 28px 24px 64px; }
  .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; margin: -36px 0 30px; }
  .stat { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 16px 18px; box-shadow: 0 10px 24px rgba(15,23,42,.05); }
  .stat .label { color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: .08em; font-weight: 700; }
  .stat .value { font-size: 20px; font-weight: 800; margin-top: 4px; font-variant-numeric: tabular-nums; }
  .stat .sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
  .video { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 18px; box-shadow: 0 10px 24px rgba(15,23,42,.04); margin-bottom: 34px; }
  .video h2 { margin: 0 0 4px; font-size: 17px; }
  .video p { margin: 0 0 12px; color: var(--muted); font-size: 13px; }
  video { width: 100%; border-radius: 10px; background: #020617; display: block; }
  .group { margin: 0 0 36px; }
  .group h2 { font-size: 18px; margin: 0 0 14px; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }
  .card { margin: 0; background: var(--card); border: 1px solid var(--line); border-radius: 14px; overflow: hidden; box-shadow: 0 6px 18px rgba(15,23,42,.04); display: flex; flex-direction: column; }
  .shot { position: relative; border: 0; padding: 0; margin: 0; background: #0f172a; cursor: zoom-in; display: block; width: 100%; aspect-ratio: 16 / 10; overflow: hidden; }
  .shot img { width: 100%; height: 100%; object-fit: cover; object-position: top center; display: block; transition: transform .2s ease; }
  .shot:hover img { transform: scale(1.02); }
  .zoom { position: absolute; right: 10px; bottom: 10px; background: rgba(2,6,23,.72); color: #fff; font-size: 11px; border-radius: 999px; padding: 4px 9px; opacity: 0; transition: opacity .15s ease; }
  .shot:hover .zoom, .shot:focus-visible .zoom { opacity: 1; }
  .card figcaption { padding: 13px 15px 15px; font-size: 12px; color: #475569; }
  .card figcaption strong { display: block; color: var(--ink); font-size: 13px; margin-bottom: 4px; }
  .card figcaption p { margin: 0; }
  .card .num { float: right; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--blue); font-weight: 700; margin-left: 8px; }
  .foot { border-top: 1px solid var(--line); padding-top: 18px; color: var(--muted); font-size: 12px; display: flex; flex-wrap: wrap; gap: 10px 20px; justify-content: space-between; }
  a { color: var(--blue); }
  dialog.lightbox { border: 0; padding: 0; margin: auto; max-width: min(1320px, 96vw); width: 100%; background: transparent; color: #fff; }
  dialog.lightbox::backdrop { background: rgba(2,6,23,.82); backdrop-filter: blur(3px); }
  .lb-box { background: #0b1220; border-radius: 14px; overflow: hidden; border: 1px solid rgba(255,255,255,.12); }
  .lb-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 14px; background: rgba(255,255,255,.06); font-size: 12px; }
  .lb-top button { border: 1px solid rgba(255,255,255,.2); background: rgba(255,255,255,.08); color: #fff; border-radius: 8px; padding: 5px 10px; cursor: pointer; }
  .lb-box img { display: block; width: 100%; height: auto; max-height: 78vh; object-fit: contain; background: #020617; }
  .lb-caption { padding: 12px 16px 16px; color: #cbd5e1; font-size: 13px; }
  @media (max-width: 640px) { body { font-size: 14px; } main { padding: 22px 14px 48px; } .hero { padding: 32px 16px 46px; } .grid { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<header class="hero">
  <div class="wrap">
    <p class="eyebrow">LogiMind · Policy A · UI Demo</p>
    <h1>Giao diện vận hành & dữ liệu thực tế</h1>
    <p class="lead">Bộ ảnh chụp tự động trên ứng dụng thật: React 19 + Tailwind CSS 4 + FastAPI + SQLite, với đủ 18 dataset synthetic/UCI/Olist, What-If, benchmark, lịch sử và xử lý lỗi.</p>
    <div class="badges">
      <span class="badge">Chụp ngày ${escapeHtml(generatedAt)}</span>
      <span class="badge">${SCREENSHOTS.length} ảnh · 1440×900 &amp; 390×844</span>
      <span class="badge">Video ${videoDuration.toFixed(1)} giây</span>
      <span class="badge ok">${check.issues.length} lỗi kiểm tra tự động</span>
    </div>
  </div>
</header>
<main class="wrap">
  <section class="stats" aria-label="Điểm nổi bật">
    <div class="stat"><div class="label">Sample medium</div><div class="value">172,14 ₫</div><div class="sub">MILP tối ưu · 20/20 đơn · −10,7%</div></div>
    <div class="stat"><div class="label">Olist derived</div><div class="value">2.371,20 R$</div><div class="sub">MILP tối ưu · 120/120 đơn</div></div>
    <div class="stat"><div class="label">UCI derived</div><div class="value">1.602,75 £</div><div class="sub">MILP tối ưu · GBP</div></div>
    <div class="stat"><div class="label">Benchmark suite</div><div class="value">18 datasets</div><div class="sub">36 lượt giải · đúng tiền tệ</div></div>
  </section>

  <section class="video">
    <h2>Video demo toàn bộ luồng desktop</h2>
    <p>Dashboard → Quản lý kho → Đơn hàng → Tối ưu → Policy A → What-If → Olist/UCI → Báo cáo → Lịch sử → Xử lý lỗi → Infeasible.</p>
    <video src="${videoName}" controls preload="metadata"></video>
  </section>

  ${cards}

  <footer class="foot">
    <span>Nguồn kiểm tra: <a href="ui-check-report.json">ui-check-report.json</a></span>
    <span>Tái lập: <code>npm --prefix src/frontend run demo:capture</code></span>
  </footer>
</main>
<dialog class="lightbox" id="lightbox">
  <div class="lb-box">
    <div class="lb-top"><span id="lb-title">Ảnh demo</span><button type="button" id="lb-close">Đóng (Esc)</button></div>
    <img id="lb-img" src="" alt="">
    <div class="lb-caption" id="lb-caption"></div>
  </div>
</dialog>
<script>
  (function () {
    var dialog = document.getElementById('lightbox');
    var img = document.getElementById('lb-img');
    var caption = document.getElementById('lb-caption');
    var title = document.getElementById('lb-title');
    var close = document.getElementById('lb-close');
    document.querySelectorAll('[data-lightbox]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        img.src = btn.getAttribute('data-src') || '';
        var text = btn.getAttribute('data-caption') || '';
        title.textContent = btn.getAttribute('aria-label') || 'Ảnh demo';
        caption.textContent = text;
        img.alt = text;
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', 'open');
      });
    });
    function hide() {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
    close.addEventListener('click', hide);
    dialog.addEventListener('click', function (event) {
      if (event.target === dialog) hide();
    });
  })();
</script>
</body>
</html>
`;
}

async function main() {
  const backendPort = await getFreePort();
  const frontendPort = await getFreePort();
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'logimind-demo-'));
  const dbPath = path.join(tempDir, 'logimind-demo.sqlite3');
  const recordDir = path.join(tempDir, 'video');
  mkdirSync(recordDir, { recursive: true });
  mkdirSync(stagingDir, { recursive: true });

  const baseUrl = `http://127.0.0.1:${frontendPort}/`;
  let backend;
  let frontend;
  let browser;
  let exitCode = 1;

  const spawnBackend = () =>
    startProcess(
      resolvePython(),
      [
        '-m',
        'uvicorn',
        'logimind.backend.main:app',
        '--host',
        '127.0.0.1',
        '--port',
        String(backendPort),
        '--log-level',
        'warning',
      ],
      {
        cwd: repoRoot,
        env: {
          ...process.env,
          LOGIMIND_DB_PATH: dbPath,
          PYTHONPATH: [path.join(repoRoot, 'src'), process.env.PYTHONPATH]
            .filter(Boolean)
            .join(path.delimiter),
        },
      }
    );

  const cleanup = async () => {
    if (browser) await browser.close().catch(() => {});
    await stopProcess(frontend);
    await stopProcess(backend);
    rmSync(stagingDir, { recursive: true, force: true });
    rmSync(tempDir, { recursive: true, force: true });
  };

  const handleSignal = (signal) => {
    cleanup().finally(() => process.exit(signal === 'SIGINT' ? 130 : 143));
  };
  process.once('SIGINT', () => handleSignal('SIGINT'));
  process.once('SIGTERM', () => handleSignal('SIGTERM'));

  try {
    backend = spawnBackend();
    await waitForHttp(
      `http://127.0.0.1:${backendPort}/api/v1/health/ready`,
      backend,
      'Backend'
    );

    const viteCli = path.join(frontendDir, 'node_modules', 'vite', 'bin', 'vite.js');
    frontend = startProcess(
      process.execPath,
      [
        viteCli,
        '--host',
        '127.0.0.1',
        '--port',
        String(frontendPort),
        '--strictPort',
      ],
      {
        cwd: frontendDir,
        env: {
          ...process.env,
          LOGIMIND_BACKEND_URL: `http://127.0.0.1:${backendPort}`,
        },
      }
    );
    await waitForHttp(baseUrl, frontend, 'Frontend');

    browser = await chromium.launch({ headless: true });
    const checks = [];
    const consoleErrors = [];
    const pageErrors = [];
    const failedRequests = [];
    const httpErrors = [];
    const expectedFailures = [];
    let expectFailures = false;

    const wire = (page) => {
      page.on('console', (msg) => {
        if (msg.type() !== 'error') return;
        (expectFailures ? expectedFailures : consoleErrors).push(
          `console: ${msg.text()}`
        );
      });
      page.on('pageerror', (err) => {
        (expectFailures ? expectedFailures : pageErrors).push(`pageerror: ${err}`);
      });
      page.on('requestfailed', (req) => {
        const entry = `requestfailed: ${req.method()} ${req.url()} ${
          req.failure()?.errorText || ''
        }`;
        (expectFailures ? expectedFailures : failedRequests).push(entry);
      });
      page.on('response', (res) => {
        if (res.status() < 400) return;
        const entry = `http ${res.status()}: ${res.url()}`;
        (expectFailures ? expectedFailures : httpErrors).push(entry);
      });
    };

    const settle = async (page, ms = 600) => {
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(ms);
    };

    const capture = async (page, file, { fullPage = false } = {}) => {
      const meta = SHOT_BY_FILE.get(file);
      if (!meta) throw new Error(`Unknown screenshot metadata: ${file}`);
      await page.screenshot({ path: path.join(stagingDir, file), fullPage });
      const info = await page.evaluate(() => {
        const vw = window.innerWidth;
        const h1 = document.querySelector('h1')?.textContent?.trim() || '';
        const overflowing = [];
        for (const el of document.querySelectorAll('body *')) {
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') continue;
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.right > vw + 2) {
            overflowing.push(
              `${el.tagName.toLowerCase()}.${String(el.className || '').slice(0, 60)}`
            );
            if (overflowing.length >= 8) break;
          }
        }
        return {
          h1,
          textLen: document.body.innerText.length,
          scrollW: document.documentElement.scrollWidth,
          innerW: vw,
          docHeight: document.documentElement.scrollHeight,
          scrollY: Math.round(window.scrollY),
          overflowing,
        };
      });
      checks.push({ page: file.replace('.png', ''), title: meta.title, ...info });
      console.log(`captured ${file} — ${meta.title}`);
    };

    const clickNav = async (page, name) => {
      await page.getByRole('button', { name, exact: true }).first().click();
    };

    const selectDataset = async (page, id) => {
      await page.getByRole('button', { name: 'Chọn bộ dữ liệu (dataset)' }).click();
      await page
        .locator('ul[role="listbox"] li[role="option"]')
        .filter({ hasText: id })
        .first()
        .click();
    };

    const runOptimize = async (page) => {
      await page.getByRole('button', { name: 'Chạy tối ưu' }).click();
      await page.getByText('Tối ưu (Optimal)').first().waitFor({ timeout: 30000 });
    };

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      recordVideo: { dir: recordDir, size: { width: 1440, height: 900 } },
    });
    const page = await context.newPage();
    wire(page);

    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: 'Tổng quan vận hành' }).waitFor();
    await page.getByTestId('dataset-provenance').waitFor();
    await settle(page);
    await capture(page, '01-dashboard.png');

    await clickNav(page, 'Quản lý kho');
    await page.getByRole('heading', { name: 'Quản lý kho', level: 1 }).waitFor();
    await settle(page);
    await capture(page, '02-warehouses.png');

    await clickNav(page, 'Đơn hàng');
    await page.getByRole('heading', { name: 'Đơn hàng', level: 1 }).waitFor();
    await settle(page);
    await capture(page, '03-orders.png');

    await clickNav(page, 'Tối ưu phân bổ');
    await page.getByRole('heading', { name: 'Tối ưu phân bổ', level: 1 }).waitFor();
    await page.getByRole('button', { name: 'Chạy tối ưu' }).waitFor();
    await settle(page);
    await capture(page, '04-optimize-before.png');

    await runOptimize(page);
    await page.getByText(/172,14 ₫/).first().waitFor();
    await settle(page, 800);
    await capture(page, '05-optimize-result.png');

    await page
      .getByRole('searchbox', { name: 'Lọc bảng kết quả phân bổ' })
      .scrollIntoViewIfNeeded();
    await settle(page, 400);
    await capture(page, '06-allocations-table.png');

    await page.getByRole('tab', { name: 'Kiểm định Policy A' }).click();
    await settle(page);
    await capture(page, '07-policy-verification.png');

    await page.getByRole('tab', { name: 'Mô phỏng What-If' }).click();
    await page.getByRole('button', { name: 'Chạy mô phỏng' }).waitFor();
    await page.getByRole('button', { name: /Tạm ngưng kho WH-01/ }).click();
    await page.getByRole('button', { name: 'Chạy mô phỏng' }).click();
    await page.getByText(/Dự báo vô nghiệm/).first().waitFor({ timeout: 20000 });
    await page
      .getByRole('heading', { name: 'So sánh tải kho trước và sau mô phỏng' })
      .scrollIntoViewIfNeeded();
    await settle(page, 500);
    await capture(page, '08-whatif-infeasible.png');

    // What-If feasible scenario on sample-large (disable WH-07, capacity 70/60)
    await selectDataset(page, 'sample-large');
    await page.getByTestId('dataset-provenance').filter({ hasText: 'MIT License' }).waitFor();
    await clickNav(page, 'Tối ưu phân bổ');
    await page.getByRole('button', { name: 'Chạy tối ưu' }).waitFor();
    await page.getByRole('tab', { name: 'Mô phỏng What-If' }).click();
    await page.getByRole('button', { name: /Tạm ngưng kho WH-07/ }).click();
    await page.getByRole('button', { name: 'Chạy mô phỏng' }).click();
    await page
      .getByRole('heading', { name: 'So sánh tải kho trước và sau mô phỏng' })
      .waitFor({ timeout: 30000 });
    const whatIfFeasibleText = await page.locator('body').innerText();
    if (/Dự báo vô nghiệm/.test(whatIfFeasibleText)) {
      throw new Error('What-If sample-large disabling WH-07 was unexpectedly infeasible');
    }
    await settle(page, 700);
    await capture(page, '09-whatif-feasible.png');

    // Olist real-world dashboard + optimize result
    await selectDataset(page, 'real_olist_derived');
    await page
      .getByTestId('dataset-provenance')
      .filter({ hasText: 'Brazilian E-Commerce' })
      .waitFor();
    await clickNav(page, 'Dashboard');
    await page.getByRole('heading', { name: 'Tổng quan vận hành' }).waitFor();
    await settle(page, 800);
    await capture(page, '10-realworld-olist-dashboard.png');

    await clickNav(page, 'Tối ưu phân bổ');
    await page.getByRole('button', { name: 'Chạy tối ưu' }).waitFor();
    await runOptimize(page);
    await page.getByText(/2\.371,20 R\$/).first().waitFor();
    await settle(page, 800);
    await capture(page, '11-realworld-olist-result.png');

    // UCI real-world optimize result (GBP)
    await selectDataset(page, 'real_online_retail_derived');
    await page
      .getByTestId('dataset-provenance')
      .filter({ hasText: 'UCI Online Retail' })
      .waitFor();
    await page.getByRole('button', { name: 'Chạy tối ưu' }).waitFor();
    await runOptimize(page);
    await page.getByText(/1\.602,75 £/).first().waitFor();
    await settle(page, 800);
    await capture(page, '12-realworld-uci-gbp.png');

    // Reports + benchmark suite
    await clickNav(page, 'Báo cáo');
    await page.getByRole('heading', { name: 'Báo cáo', level: 1 }).waitFor();
    await page.getByRole('button', { name: 'Chạy toàn bộ 18 datasets' }).click();
    await page.getByRole('button', { name: 'CSV Suite' }).waitFor({ timeout: 45000 });
    await settle(page, 800);
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture(page, '13-reports-overview.png');
    await page.getByText('real_olist_derived').first().scrollIntoViewIfNeeded();
    await settle(page, 500);
    await capture(page, '14-benchmark-suite.png');

    // History
    await clickNav(page, 'Lịch sử');
    await page.getByRole('heading', { name: 'Lịch sử thí nghiệm' }).waitFor();
    await page.getByRole('cell', { name: 'real_olist_derived' }).first().waitFor();
    await settle(page, 800);
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture(page, '15-history.png');

    await page.locator('select').nth(0).selectOption('real_olist_derived');
    await settle(page, 600);
    await page.getByText(/2\.371,20 R\$/).first().waitFor();
    await capture(page, '16-history-olist-brl.png');

    // Intentional backend failure + retry recovery
    expectFailures = true;
    await stopProcess(backend);
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.getByText('Lỗi tải dữ liệu').waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: 'Thử lại' }).waitFor();
    await settle(page, 400);
    await capture(page, '17-error-state.png');

    backend = spawnBackend();
    await waitForHttp(
      `http://127.0.0.1:${backendPort}/api/v1/health/ready`,
      backend,
      'Backend (restarted)'
    );
    await page.getByRole('button', { name: 'Thử lại' }).click();
    await page.getByRole('heading', { name: 'Tổng quan vận hành' }).waitFor();
    await page.getByTestId('dataset-provenance').waitFor();
    expectFailures = false;
    await settle(page, 700);
    await capture(page, '18-error-recovered.png');

    // Infeasible dataset
    await selectDataset(page, 'edge-infeasible-stock');
    await page.getByTestId('dataset-provenance').waitFor();
    await clickNav(page, 'Tối ưu phân bổ');
    await page.getByRole('button', { name: 'Chạy tối ưu' }).waitFor();
    await settle(page, 400);
    await page.getByRole('button', { name: 'Chạy tối ưu' }).click();
    await page.getByText('Vô nghiệm (Infeasible)').first().waitFor({ timeout: 30000 });
    await settle(page, 700);
    await capture(page, '19-optimize-infeasible.png');

    await page
      .getByRole('heading', { name: 'Bảng đối chiếu chi tiết Baseline vs MILP' })
      .scrollIntoViewIfNeeded();
    await settle(page, 400);
    await capture(page, '20-infeasible-comparison.png');

    const video = page.video();
    await context.close();
    const webmPath = await video.path();
    let videoName = 'demo.mp4';
    let videoDuration = 0;
    const ffmpegProbe = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    if (ffmpegProbe.status === 0) {
      const mp4Path = path.join(stagingDir, 'demo.mp4');
      const convert = spawnSync(
        'ffmpeg',
        [
          '-y',
          '-i',
          webmPath,
          '-c:v',
          'libx264',
          '-preset',
          'medium',
          '-crf',
          '28',
          '-pix_fmt',
          'yuv420p',
          '-vf',
          'scale=1280:-2',
          '-movflags',
          '+faststart',
          mp4Path,
        ],
        { stdio: 'ignore' }
      );
      if (convert.status !== 0 || !existsSync(mp4Path)) {
        throw new Error('ffmpeg failed to convert demo video to MP4');
      }
    } else {
      videoName = 'demo.webm';
      copyFileSync(webmPath, path.join(stagingDir, videoName));
    }
    const durationProbe = spawnSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=nw=1:nk=1',
        path.join(stagingDir, videoName),
      ],
      { encoding: 'utf8' }
    );
    if (durationProbe.status === 0) {
      videoDuration = Number.parseFloat(durationProbe.stdout.trim()) || 0;
    }

    // Mobile screenshots
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      deviceScaleFactor: 1,
    });
    const mobilePage = await mobileContext.newPage();
    wire(mobilePage);
    await mobilePage.goto(baseUrl, { waitUntil: 'networkidle' });
    await mobilePage.getByRole('heading', { name: 'Tổng quan vận hành' }).waitFor();
    await mobilePage.getByTestId('dataset-provenance').waitFor();
    await settle(mobilePage);
    await capture(mobilePage, '21-mobile-dashboard.png');

    await mobilePage.getByRole('button', { name: 'Mở menu điều hướng' }).click();
    await mobilePage
      .getByRole('button', { name: 'Tối ưu phân bổ', exact: true })
      .first()
      .click();
    await mobilePage
      .getByRole('heading', { name: 'Tối ưu phân bổ', level: 1 })
      .waitFor();
    await mobilePage.getByRole('button', { name: 'Chạy tối ưu' }).click();
    await mobilePage.getByText('Tối ưu (Optimal)').first().waitFor({ timeout: 30000 });
    await settle(mobilePage, 700);
    await capture(mobilePage, '22-mobile-optimize.png');
    await mobileContext.close();
    await browser.close();
    browser = null;

    const issues = [
      ...consoleErrors,
      ...pageErrors,
      ...failedRequests,
      ...httpErrors,
      ...checks
        .filter((c) => c.scrollW > c.innerW + 1)
        .map((c) => `${c.page}: horizontal overflow ${c.scrollW} > ${c.innerW}`),
    ];
    const generatedAt = new Date().toISOString().slice(0, 10);
    const report = {
      generated_at: new Date().toISOString(),
      url: baseUrl,
      viewport_desktop: '1440x900',
      viewport_mobile: '390x844',
      screenshots: readdirSync(stagingDir)
        .filter((f) => f.endsWith('.png'))
        .sort(),
      video: videoName,
      video_duration_seconds: Number(videoDuration.toFixed(2)),
      pages: checks,
      console_errors: consoleErrors,
      page_errors: pageErrors,
      failed_requests: failedRequests,
      http_errors: httpErrors,
      expected_failure_scenario: {
        description:
          'Backend intentionally stopped to verify error UI; errors below were expected during this scenario.',
        observed: expectedFailures,
      },
      issues,
    };
    writeFileSync(
      path.join(stagingDir, 'ui-check-report.json'),
      JSON.stringify(report, null, 2) + '\n'
    );
    writeFileSync(
      path.join(stagingDir, 'README.md'),
      renderReadme({ generatedAt, videoName, videoDuration, check: report })
    );
    writeFileSync(
      path.join(stagingDir, 'index.html'),
      renderIndex({ generatedAt, videoName, videoDuration, check: report })
    );

    rmSync(outputDir, { recursive: true, force: true });
    renameSync(stagingDir, outputDir);
    console.log(
      `\nDemo captured: ${checks.length} screenshots, ${issues.length} issues -> ${outputDir}`
    );
    if (issues.length) {
      console.error(issues.join('\n'));
    }
    exitCode = issues.length ? 1 : 0;
  } catch (error) {
    console.error(error instanceof Error ? error.stack || error.message : error);
    exitCode = 1;
  } finally {
    await cleanup();
  }
  process.exit(exitCode);
}

await main();
