# Frontend Audit — LogiMind

> Audit date: 2026-12-21 (pre-P3 snapshot of the JavaScript/JSX frontend)
> **Cập nhật P3:** frontend đã chuyển sang TypeScript strict (`App.tsx`, `services/api.ts`), có 15 Vitest test với coverage gate, 10 Playwright E2E và bundle tách chunk. Xem [POST_AUDIT_IMPROVEMENTS.md](POST_AUDIT_IMPROVEMENTS.md).
> Scope: `src/frontend/` (React 18 + Vite 6, JavaScript/JSX), `src/frontend/src/services/api.js`, `vite.config.js`, `docs/api-contract.md`.

## 1. Architecture inspected

| File | Role |
| :--- | :--- |
| `src/frontend/src/main.jsx` | Single-file React SPA: sidebar navigation, topbar dataset selector + backend status, pages Dashboard / Quản lý kho / Đơn hàng / Tối ưu phân bổ / Báo cáo / Lịch sử, components `Metrics`, `Compare`, `Assignments`, `Warehouses`, `Orders`, `WarehouseBars`, `Reports`, `HistoryPage`. |
| `src/frontend/src/services/api.js` | Fetch wrapper with envelope parsing and error code/status; functions `fetchHealth`, `fetchDatasets`, `fetchDatasetDetail`, `fetchRuns`, `fetchRunDetail`, `runCompareAllocation`, `runSingleAllocation`. |
| `src/frontend/vite.config.js` | React plugin; dev proxy `/api` -> `LOGIMIND_BACKEND_URL` (default `http://127.0.0.1:8000`). |
| `src/frontend/src/style.css` | Responsive CSS (1100px / 760px breakpoints), tag colors (green/blue/gray/amber). |
| `src/frontend/index.html` | Viewport meta, inline favicon, title `LogiMind - Phân bổ đa kho`. |

State is local React state (`useState`/`useMemo`/`useEffect`), no external state library or router; page switching is state-driven. No hardcoded allocation results or simulated algorithms remain.

## 2. Functional verification checklist

| # | Function | Status | Evidence |
| :--- | :--- | :--- | :--- |
| 1 | Load/select dataset | Verified | `GET /datasets` populates selector; `GET /datasets/{id}` loads detail; default now selects `sample-small`. Browser MCP check showed 10 datasets and `sample-small` stats (3 orders, 2 warehouses, 2 SKUs). |
| 2 | Submit allocation request | Verified | Button calls `/api/v1/allocations/compare` or `/allocations/run`; loading state `Đang chạy...`; disabled while running. Browser click produced results. |
| 3 | Choose algorithm if API supports | Verified | Added selector: `So sánh Baseline + MILP`, `Chỉ MILP`, `Chỉ Baseline`; single-run path calls `POST /allocations/run` with chosen algorithm. API tests cover both algorithms; browser verified compare mode. |
| 4 | Display results | Verified | Metrics show status, assigned/total + progress bar, cost, warehouses used, termination reason; allocation table shows order/warehouse/cost/status. Browser showed FEASIBLE/OPTIMAL, 3/3, 12 ₫, WH-01/WH-02 allocations. |
| 5 | Display unassigned orders | Verified | Dashboard stat computes unassigned from response summary/assigned count; for infeasible/no-solution assigned=0 -> unassigned=total; donut chart. Not a separate unassigned list because Policy A returns none on valid success. |
| 6 | Display cost | Verified | `costOf` helper resolves top-level or `summary.shipping_cost`; displays `—` for null; browser showed 12 ₫. |
| 7 | Compare Baseline and MILP | Verified | Side-by-side panels + comparison table (status, total cost, termination reason, fulfilled orders, savings %); browser compare shown; bug `−0.0%` for equal costs fixed to `0%`. |
| 8 | Show error when request fails | Verified | `runError` panel with `[CODE] message`; network/backend status banner; `dataError` for dataset load; empty/loading states present. Invalid inline API error envelope parsed by `api.js`. |
| 9 | Retrieve history if backend supports | Verified | History page fetches `GET /api/v1/runs?limit=50` from SQLite, shows status badge, dataset, algorithm, timestamp, cost, termination reason; reload button; browser showed both persisted runs (MILP OPTIMAL, BASELINE FEASIBLE) for `sample-small`. |

## 3. Issues found and fixed

| ID | Severity | Finding | Fix |
| :--- | :--- | :--- | :--- |
| FE-001 | P1 | Default dataset lookup used `'sample_small'`, but canonical `dataset_id` is `'sample-small'`; UI fell back to alphabetical first fixture. | Changed preferred id to `sample-small`; browser confirmed selection. |
| FE-002 | P1 | UI only called `/compare`; could not run a single algorithm even though API supports `/run`; single-run result lacked top-level cost display. | Added algorithm selector and `runSingleAllocation`; constructed compare-shaped payload for single side; `costOf` falls back to `summary.shipping_cost`. |
| FE-003 | P1 | History was browser-session-only and showed every status with green check; backend runs were not read back. | `fetchRuns` integration, status-aware tags (green/amber/gray), `created_at`/`termination_reason`/`algorithm`, refresh button/error state. |
| FE-004 | P2 | Vite proxy target hardcoded to port 8000 (occupied by other local services on this machine). | `LOGIMIND_BACKEND_URL` env override in `vite.config.js`; documented in README/frontend README. |
| FE-005 | P3 | Title said "SmartAlloc"; mobile menu button lacked accessible label; equal-cost compare showed `−0.0%`; stale panel title for single-run allocation detail. | Title updated to LogiMind; `aria-label` added; zero savings label `0%`; detail title follows displayed algorithm. |
| FE-006 | P2 | Frontend README described old mock prototype ("chưa có backend/API"). | Rewritten to actual functionality, commands, proxy override and limitations. |

## 4. Live verification evidence (browser MCP + servers)

- Started Uvicorn on `127.0.0.1:8012` with temporary SQLite DB and Vite dev server on `127.0.0.1:5174` with `LOGIMIND_BACKEND_URL=http://127.0.0.1:8012`.
- Browser MCP opened `http://127.0.0.1:5174/`: title `LogiMind - Phân bổ đa kho`; text showed `Backend API Connected`, dataset selector with `sample-small` selected and 3 orders/2 warehouses/2 SKUs.
- Clicked **Tối ưu phân bổ** -> **Chạy tối ưu**: displayed Baseline `FEASIBLE`, `HEURISTIC_COMPLETE`, `12 ₫`, 3/3; MILP `OPTIMAL`, `OPTIMALITY_PROVEN`, `12 ₫`, 3/3; allocation rows ORD-001 -> WH-01 (4), ORD-002 -> WH-01 (5), ORD-003 -> WH-02 (3).
- Clicked **Lịch sử**: displayed persisted `OPTIMAL / sample-small / MILP / 12 ₫ / OPTIMALITY_PROVEN` and `FEASIBLE / sample-small / BASELINE / 12 ₫ / HEURISTIC_COMPLETE`.
- Also verified through Vite proxy with local HTTP: health, datasets, compare on `sample-medium` (Baseline 192.82, MILP 172.14, saving 20.68 / 10.725%), runs list (2 runs), invalid inline dataset -> 400 validation envelope.
- Browser tab opened for the test was closed; servers killed; temp DB removed.

## 5. Responsive layout & accessibility

- CSS responsive breakpoints exist for <=1100px and <=760px (sidebar collapse, single-column grids, mobile topbar overflow handled in commit `520bd95`). Mobile screenshots in `docs/audit/ui-demo/` were re-captured on 2026-12-22.
- Buttons have visible labels; dataset selector and algorithm selector have `aria-label`; mobile menu button got `aria-label`. Tables have headers. No automated accessibility audit (axe/lighthouse) was run; no keyboard-only walkthrough test.
- No automated browser rendering after the last small changes beyond the manual browser MCP verification above.

## 6. TypeScript readiness & test coverage

- Code is JavaScript/JSX with typed-ish JSDoc-free props; `api.js` is isolated so migration to TypeScript is straightforward, but **no TypeScript config, types, lint, or typecheck exists**.
- No frontend unit/component tests and no automated browser E2E (Playwright) in repository. Vite production build passes (`npm --prefix src/frontend run build`), with a >500 kB chunk warning from `recharts`/`lucide-react` bundle.
- Demo assets in `docs/audit/ui-demo/` were re-captured on 2026-12-22 for the integrated React 19 + Tailwind UI (22 screenshots: dashboard, real-world Olist/UCI, What-If feasible/infeasible, benchmark suite, history, backend error/recovery, infeasible, mobile; `demo.mp4`; reproducible via `npm --prefix src/frontend run demo:capture`).
