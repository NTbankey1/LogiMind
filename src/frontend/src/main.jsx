import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  LayoutDashboard,
  Warehouse,
  ShoppingCart,
  GitBranch,
  ChartNoAxesCombined,
  History,
  Search,
  Bell,
  Play,
  RefreshCw,
  Package,
  Truck,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  CircleHelp,
  Menu,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import './style.css';
import {
  fetchDatasets,
  fetchDatasetDetail,
  fetchHealth,
  runCompareAllocation,
} from './services/api';

const fmt = (n) =>
  n === null || n === undefined
    ? '—'
    : `${new Intl.NumberFormat('vi-VN').format(Math.round(n))} ₫`;

function App() {
  const [page, setPage] = useState('Dashboard');
  const [mobile, setMobile] = useState(false);
  const [query, setQuery] = useState('');

  const [backendOk, setBackendOk] = useState(null);
  const [datasets, setDatasets] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [dataset, setDataset] = useState(null);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState('');

  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState('');
  const [compareResult, setCompareResult] = useState(null);
  const [historyList, setHistoryList] = useState([]);

  useEffect(() => {
    let active = true;
    async function init() {
      setLoadingData(true);
      setDataError('');
      try {
        await fetchHealth();
        if (active) setBackendOk(true);
        const list = await fetchDatasets();
        if (!active) return;
        const items = Array.isArray(list) ? list : [];
        setDatasets(items);
        const preferred =
          items.find((d) => d.dataset_id === 'sample_small') || items[0];
        if (preferred) {
          setSelectedId(preferred.dataset_id);
        }
      } catch (err) {
        if (!active) return;
        setBackendOk(false);
        setDataError(err.message || 'Không thể kết nối Backend API');
      } finally {
        if (active) setLoadingData(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    setCompareResult(null);
    setRunError('');
    fetchDatasetDetail(selectedId)
      .then((detail) => {
        if (active) setDataset(detail);
      })
      .catch((err) => {
        if (active) setDataError(err.message || 'Không tải được chi tiết dataset');
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  async function handleRunOptimization() {
    if (!selectedId) return;
    setRunning(true);
    setRunError('');
    try {
      const res = await runCompareAllocation(selectedId, 30);
      setCompareResult(res);
      setHistoryList((prev) => [
        {
          id: `${selectedId}-${Date.now()}`,
          datasetId: selectedId,
          time: new Date().toLocaleTimeString('vi-VN'),
          baselineStatus: res?.baseline?.status,
          milpStatus: res?.milp?.status,
          milpCost: res?.milp?.shipping_cost,
        },
        ...prev,
      ]);
    } catch (err) {
      setRunError(err.message || 'Lỗi khi chạy tối ưu');
    } finally {
      setRunning(false);
    }
  }

  const warehouses = dataset?.warehouses || [];
  const orders = dataset?.orders || [];
  const milpData = compareResult?.milp || null;
  const baselineData = compareResult?.baseline || null;

  const skuCount = useMemo(() => {
    const skus = new Set();
    warehouses.forEach((w) =>
      Object.keys(w.inventory || {}).forEach((k) => skus.add(k))
    );
    return skus.size;
  }, [warehouses]);

  const filteredOrders = useMemo(
    () =>
      orders.filter((o) =>
        String(o.order_id || '')
          .toLowerCase()
          .includes(query.toLowerCase())
      ),
    [orders, query]
  );

  const nav = [
    ['Dashboard', LayoutDashboard],
    ['Quản lý kho', Warehouse],
    ['Đơn hàng', ShoppingCart],
    ['Tối ưu phân bổ', GitBranch],
    ['Báo cáo', ChartNoAxesCombined],
    ['Lịch sử', History],
  ];

  const assignedCount = milpData?.assigned_orders ?? milpData?.summary?.assigned_orders ?? 0;
  const unassignedCount = milpData
    ? (milpData.summary?.unassigned_orders ?? Math.max(0, orders.length - assignedCount))
    : orders.length;

  const stats = [
    { label: 'Tổng đơn hàng', value: orders.length, sub: selectedId || 'Chưa chọn dataset', icon: ShoppingCart },
    { label: 'Số kho vận hành', value: warehouses.length, sub: 'Kho trong dataset', icon: Warehouse },
    { label: 'Tổng SKU', value: skuCount, sub: 'Danh mục sản phẩm', icon: Package },
    {
      label: 'Đơn chưa phân bổ (MILP)',
      value: unassignedCount,
      sub: milpData ? `Trạng thái: ${milpData.status}` : 'Chưa chạy tối ưu',
      icon: Truck,
    },
  ];

  return (
    <div className="app">
      <aside className={`sidebar ${mobile ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-icon">
            <GitBranch size={23} />
          </div>
          <div>
            <strong>LogiMind</strong>
            <small>LOGISTICS OPTIMIZER</small>
          </div>
        </div>
        <div className="nav-label">WORKSPACE</div>
        {nav.map(([name, Icon]) => (
          <button
            key={name}
            className={`navitem ${page === name ? 'active' : ''}`}
            onClick={() => {
              setPage(name);
              setMobile(false);
            }}
          >
            <Icon size={18} />
            <span>{name}</span>
            {name === 'Tối ưu phân bổ' && <span className="navdot" />}
          </button>
        ))}
        <div className="side-bottom">
          <div className="profile">
            <div className="avatar">LM</div>
            <div>
              <b>LogiMind Team</b>
              <small>Policy A · FastAPI</small>
            </div>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <button className="mobilebtn" onClick={() => setMobile(!mobile)}>
            <Menu />
          </button>
          <div className="crumb">
            Workspace <ChevronRight size={14} /> <b>{page}</b>
          </div>
          <div className="top-actions">
            {datasets.length > 0 && (
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                aria-label="Chọn dataset"
              >
                {datasets.map((d) => (
                  <option key={d.dataset_id} value={d.dataset_id}>
                    {d.dataset_id} ({d.num_orders} đơn / {d.num_warehouses} kho)
                  </option>
                ))}
              </select>
            )}
            <div className="status">
              <span />
              {backendOk === true
                ? 'Backend API Connected'
                : backendOk === false
                ? 'Backend Disconnected'
                : 'Đang kiểm tra API...'}
            </div>
            <button className="iconbtn" aria-label="Thông báo">
              <Bell size={18} />
            </button>
          </div>
        </header>

        <div className="content">
          {dataError && (
            <div className="panel" style={{ borderColor: '#ef4444', marginBottom: 16 }}>
              <AlertTriangle size={18} color="#ef4444" />{' '}
              <b>Lỗi kết nối Backend:</b> {dataError}
            </div>
          )}

          <div className="pagehead">
            <div>
              <div className="eyebrow">LOGIMIND · POLICY A OPTIMIZATION</div>
              <h1>{page === 'Dashboard' ? 'Tổng quan vận hành' : page}</h1>
              <p>
                Phân bổ đơn hàng giữa các kho bằng thuật toán Greedy Baseline và MILP qua FastAPI.
              </p>
            </div>
            <button
              className="primary"
              onClick={() => setPage('Tối ưu phân bổ')}
            >
              <GitBranch size={17} /> Tối ưu phân bổ
            </button>
          </div>

          {loadingData ? (
            <div className="panel">Đang tải dữ liệu từ Backend API...</div>
          ) : page === 'Tối ưu phân bổ' ? (
            <>
              <div className="opt-banner">
                <div className="banner-icon">
                  <GitBranch size={22} />
                </div>
                <div>
                  <b>Chạy tối ưu phân bổ ({selectedId})</b>
                  <p>
                    Gọi trực tiếp Backend `/api/v1/allocations/compare` để so sánh Baseline và MILP.
                  </p>
                </div>
                <button
                  className="primary runbtn"
                  disabled={running || !selectedId}
                  onClick={handleRunOptimization}
                >
                  <Play size={17} fill="currentColor" />{' '}
                  {running ? 'Đang chạy...' : 'Chạy tối ưu'}
                </button>
              </div>

              {runError && (
                <div className="panel" style={{ borderColor: '#ef4444', marginBottom: 16 }}>
                  <AlertTriangle size={18} color="#ef4444" /> <b>Kết quả:</b> {runError}
                </div>
              )}

              <div className="grid2 compare">
                <div className="panel">
                  <div className="panelhead">
                    <div>
                      <h3>Baseline (Greedy)</h3>
                      <small>Thuật toán tham lam chuẩn đối chiếu</small>
                    </div>
                    <span className="tag gray">Benchmark</span>
                  </div>
                  {baselineData ? (
                    <Metrics r={baselineData} totalOrders={orders.length} totalWarehouses={warehouses.length} />
                  ) : (
                    <div className="empty">
                      <CircleHelp />
                      <span>Nhấn "Chạy tối ưu" để xem kết quả Baseline</span>
                    </div>
                  )}
                </div>

                <div className="panel smartpanel">
                  <div className="panelhead">
                    <div>
                      <h3>MILP (HiGHS)</h3>
                      <small>Nghiệm tối ưu toán học Policy A</small>
                    </div>
                    <span className="tag blue">Optimal / MILP</span>
                  </div>
                  {milpData ? (
                    <Metrics r={milpData} totalOrders={orders.length} totalWarehouses={warehouses.length} />
                  ) : (
                    <div className="empty">
                      <GitBranch />
                      <span>Nhấn "Chạy tối ưu" để xem kết quả MILP</span>
                    </div>
                  )}
                </div>
              </div>

              {compareResult && (
                <>
                  <div className="panel">
                    <div className="panelhead">
                      <div>
                        <h3>So sánh kết quả</h3>
                        <small>Dữ liệu trả về từ Backend & SQLite</small>
                      </div>
                      <button
                        className="outline"
                        onClick={() => setCompareResult(null)}
                      >
                        <RefreshCw size={15} /> Reset
                      </button>
                    </div>
                    <Compare base={baselineData} milp={milpData} totalOrders={orders.length} />
                  </div>
                  <div className="panel">
                    <div className="panelhead">
                      <div>
                        <h3>Chi tiết phân bổ MILP</h3>
                        <small>Kho được gán cho từng đơn hàng</small>
                      </div>
                    </div>
                    <Assignments data={milpData?.allocations || []} />
                  </div>
                </>
              )}
            </>
          ) : page === 'Quản lý kho' ? (
            <Warehouses warehouses={warehouses} />
          ) : page === 'Đơn hàng' ? (
            <Orders filtered={filteredOrders} query={query} setQuery={setQuery} />
          ) : page === 'Báo cáo' ? (
            <Reports compareResult={compareResult} totalOrders={orders.length} />
          ) : page === 'Lịch sử' ? (
            <HistoryPage historyList={historyList} />
          ) : (
            <>
              <div className="stats">
                {stats.map((s, i) => (
                  <div className="stat" key={i}>
                    <div className="stat-top">
                      <span>{s.label}</span>
                      <div className="stat-icon">
                        <s.icon size={18} />
                      </div>
                    </div>
                    <strong>{s.value}</strong>
                    <small>{s.sub}</small>
                  </div>
                ))}
              </div>
              <div className="grid2">
                <div className="panel">
                  <div className="panelhead">
                    <div>
                      <h3>Trạng thái đơn hàng</h3>
                      <small>Theo kết quả MILP gần nhất</small>
                    </div>
                  </div>
                  <div className="donutwrap">
                    <ResponsiveContainer width="100%" height={220}>
                      <PieChart>
                        <Pie
                          data={[
                            { name: 'Chưa phân bổ', value: unassignedCount },
                            { name: 'Đã phân bổ', value: assignedCount },
                          ]}
                          dataKey="value"
                          innerRadius={60}
                          outerRadius={82}
                          paddingAngle={4}
                        >
                          <Cell fill="#dbeafe" />
                          <Cell fill="#2563eb" />
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="panel">
                  <div className="panelhead">
                    <div>
                      <h3>Năng lực xử lý kho</h3>
                      <small>Capacity (đơn) từ dataset {selectedId}</small>
                    </div>
                  </div>
                  <WarehouseBars warehouses={warehouses} />
                </div>
              </div>
            </>
          )}

          <footer>
            LogiMind <span>·</span> Smart Logistics MWOAP — Connected to FastAPI Backend
          </footer>
        </div>
      </main>
    </div>
  );
}

function Metrics({ r, totalOrders, totalWarehouses }) {
  const assigned = r?.assigned_orders ?? r?.summary?.assigned_orders ?? 0;
  const percent = totalOrders ? Math.round((assigned / totalOrders) * 100) : 0;
  const usedWh = new Set((r?.allocations || []).map((a) => a.warehouse_id)).size;
  return (
    <div className="metricgrid">
      <div>
        <small>Trạng thái</small>
        <b>{r?.status || '—'}</b>
      </div>
      <div>
        <small>Đơn được phân bổ</small>
        <b>
          {assigned}/{totalOrders}
        </b>
        <div className="progress">
          <i style={{ width: `${percent}%` }} />
        </div>
      </div>
      <div>
        <small>Tổng chi phí vận chuyển</small>
        <b>{fmt(r?.shipping_cost)}</b>
      </div>
      <div>
        <small>Kho sử dụng</small>
        <b>
          {usedWh}/{totalWarehouses}
        </b>
      </div>
    </div>
  );
}

function Compare({ base, milp, totalOrders }) {
  const a = base?.shipping_cost;
  const b = milp?.shipping_cost;
  const saved = a != null && b != null && a > 0 ? ((a - b) / a) * 100 : null;
  return (
    <div className="comparetable">
      <div className="compare-row compare-header">
        <span>Chỉ số</span>
        <span>Baseline</span>
        <span>MILP</span>
      </div>
      <div className="compare-row">
        <span>Trạng thái</span>
        <b>{base?.status || '—'}</b>
        <b>{milp?.status || '—'}</b>
      </div>
      <div className="compare-row">
        <span>Tổng chi phí</span>
        <b>{fmt(a)}</b>
        <b>
          {fmt(b)}{' '}
          {saved !== null && (
            <span className="saving">
              {saved >= 0 ? `−${saved.toFixed(1)}%` : `+${Math.abs(saved).toFixed(1)}%`}
            </span>
          )}
        </b>
      </div>
      <div className="compare-row">
        <span>Đơn được đáp ứng</span>
        <b>
          {base?.assigned_orders ?? base?.summary?.assigned_orders ?? 0}/{totalOrders}
        </b>
        <b>
          {milp?.assigned_orders ?? milp?.summary?.assigned_orders ?? 0}/{totalOrders}
        </b>
      </div>
    </div>
  );
}

function Assignments({ data }) {
  if (!data.length) {
    return <div className="empty">Không có phân bổ nào được tạo.</div>;
  }
  return (
    <div className="tablewrap">
      <table>
        <thead>
          <tr>
            <th>Đơn hàng</th>
            <th>Kho phân bổ</th>
            <th>Chi phí</th>
            <th>Trạng thái</th>
          </tr>
        </thead>
        <tbody>
          {data.map((x) => (
            <tr key={x.order_id}>
              <td>
                <b>{x.order_id}</b>
              </td>
              <td>
                <span className="tag blue">{x.warehouse_id}</span>
              </td>
              <td>{fmt(x.shipping_cost)}</td>
              <td>
                <span className="tag green">
                  <CheckCircle2 size={13} /> Đã phân bổ
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Warehouses({ warehouses }) {
  return (
    <div className="panel">
      <div className="panelhead">
        <div>
          <h3>Danh sách kho</h3>
          <small>{warehouses.length} kho trong dataset hiện tại</small>
        </div>
      </div>
      <div className="warehousecards">
        {warehouses.map((w) => (
          <div className="whcard" key={w.warehouse_id}>
            <div className="whicon">
              <Warehouse />
            </div>
            <b>{w.warehouse_id}</b>
            <div className="capacity">
              <span>Năng lực xử lý</span>
              <b>{w.capacity_orders} đơn / kỳ</b>
            </div>
            <div className="stocklist">
              {Object.entries(w.inventory || {}).map(([k, v]) => (
                <div key={k}>
                  <span>{k}</span>
                  <b>{v}</b>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Orders({ filtered, query, setQuery }) {
  return (
    <>
      <div className="tabletools">
        <div className="search">
          <Search size={16} />
          <input
            placeholder="Tìm mã đơn hàng..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Mã đơn</th>
              <th>Sản phẩm (SKU)</th>
              <th>Số kho khả dụng</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((o) => (
              <tr key={o.order_id}>
                <td>
                  <b>{o.order_id}</b>
                </td>
                <td>
                  {Object.entries(o.items || {})
                    .map(([k, v]) => `${k} ×${v}`)
                    .join(', ')}
                </td>
                <td>{Object.keys(o.shipping_costs || {}).length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function WarehouseBars({ warehouses }) {
  const data = warehouses.map((w) => ({
    name: w.warehouse_id,
    capacity: w.capacity_orders,
  }));
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 12, right: 20, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="name" />
        <YAxis />
        <Tooltip />
        <Bar dataKey="capacity" name="Năng lực" fill="#2563eb" radius={[5, 5, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function Reports({ compareResult, totalOrders }) {
  return (
    <div className="panel">
      <div className="panelhead">
        <div>
          <h3>Báo cáo hiệu quả phân bổ</h3>
          <small>{compareResult ? 'Kết quả so sánh gần nhất' : 'Chưa có kết quả'}</small>
        </div>
      </div>
      {compareResult ? (
        <Compare
          base={compareResult.baseline}
          milp={compareResult.milp}
          totalOrders={totalOrders}
        />
      ) : (
        <div className="empty">Hãy chạy tối ưu ở trang Tối ưu phân bổ để tạo báo cáo.</div>
      )}
    </div>
  );
}

function HistoryPage({ historyList }) {
  return (
    <div className="panel">
      <div className="panelhead">
        <div>
          <h3>Lịch sử chạy tối ưu</h3>
          <small>Các phiên chạy trong trình duyệt hiện tại</small>
        </div>
      </div>
      {historyList.length ? (
        historyList.map((h) => (
          <div className="historyrow" key={h.id}>
            <span className="tag green">
              <CheckCircle2 /> {h.milpStatus}
            </span>
            <b>{h.datasetId}</b>
            <small>
              {h.time} · MILP: {fmt(h.milpCost)}
            </small>
          </div>
        ))
      ) : (
        <div className="empty">
          <History />
          <span>Chưa có lịch sử. Hãy chạy tối ưu phân bổ.</span>
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
