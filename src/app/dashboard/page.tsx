import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/auth/currentUser';
import { logoutAction } from '@/app/actions/auth';
import Link from 'next/link';
import { getOwnerDashboardData } from '@/server/services/dashboardService';
import { getVisibleNavItems } from './navItems';

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }

  // Filter items visible to the authenticated role
  const visibleNav = getVisibleNavItems(user.role);

  // Live Owner Dashboard Queries
  const isOwnerOrAdmin = user.role === 'OWNER' || user.role === 'ADMIN';
  let ownerKpis = null;
  if (isOwnerOrAdmin) {
    try {
      ownerKpis = await getOwnerDashboardData(user);
    } catch (e) {
      console.error('Failed to load owner KPIs:', e);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100">
      {/* Top Navigation Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex justify-between items-center">
          <div>
            <h1 className="text-lg font-bold text-slate-900">Demo Snacks Pvt Ltd</h1>
            <p className="text-xs text-slate-500">Order-to-Audit Management System</p>
          </div>
          <div className="flex items-center space-x-4">
            <div className="text-right">
              <span className="block text-sm font-semibold text-slate-800">{user.name}</span>
              <span className="inline-block px-2 py-0.5 text-xs font-medium rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                {user.role}
              </span>
            </div>
            <form action={logoutAction}>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-medium rounded border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 cursor-pointer"
              >
                Sign Out
              </button>
            </form>
          </div>
        </div>
      </header>

      {/* Main Role-Specific Workspace */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {ownerKpis && (
          <section className="mb-10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 mb-6 border-b border-slate-200 gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-2xl font-black text-slate-900 tracking-tight">Factory Executive Dashboard</h2>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                    Live Queries
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Real-time operational metrics directly computed from transactions, order book and inventory ledger
                </p>
              </div>
              <div className="text-xs text-slate-400 font-mono">
                Updated: {ownerKpis.generatedAt.toLocaleTimeString()}
              </div>
            </div>

            {/* 7 Key Metrics Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3 mb-6">
              {/* 1. Today's Orders */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
                <div>
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">Today's Orders</span>
                  <p className="text-2xl font-black text-slate-900 mt-1">{ownerKpis.todayOrders.count}</p>
                </div>
                <p className="text-xs text-slate-500 font-medium mt-2">₹{ownerKpis.todayOrders.totalValue.toFixed(2)}</p>
              </div>

              {/* 2. Pending Orders */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
                <div>
                  <span className="text-xs font-bold text-amber-700 uppercase tracking-wider block">Pending Orders</span>
                  <p className="text-2xl font-black text-amber-800 mt-1">{ownerKpis.pendingOrders.count}</p>
                </div>
                <p className="text-xs text-amber-600 font-medium mt-2">₹{ownerKpis.pendingOrders.totalValue.toFixed(2)}</p>
              </div>

              {/* 3. Finished Goods */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
                <div>
                  <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider block">Finished Goods</span>
                  <p className="text-2xl font-black text-emerald-800 mt-1">{ownerKpis.finishedGoodsStock.totalPackets.toString()}</p>
                </div>
                <p className="text-xs text-emerald-600 font-medium mt-2">packets in warehouse</p>
              </div>

              {/* 4. Raw Material Alerts */}
              <div className={`p-4 rounded-xl border shadow-sm flex flex-col justify-between ${
                ownerKpis.rawMaterialAlerts.count > 0 ? 'bg-red-50/50 border-red-200' : 'bg-white border-slate-200'
              }`}>
                <div>
                  <span className={`text-xs font-bold uppercase tracking-wider block ${
                    ownerKpis.rawMaterialAlerts.count > 0 ? 'text-red-700' : 'text-slate-500'
                  }`}>Raw Material</span>
                  <p className={`text-2xl font-black mt-1 ${
                    ownerKpis.rawMaterialAlerts.count > 0 ? 'text-red-800' : 'text-slate-900'
                  }`}>{ownerKpis.rawMaterialAlerts.count}</p>
                </div>
                <p className="text-xs text-slate-500 font-medium mt-2">below reorder level</p>
              </div>

              {/* 5. Variance Alerts */}
              <div className={`p-4 rounded-xl border shadow-sm flex flex-col justify-between ${
                ownerKpis.varianceAlerts.count > 0 ? 'bg-amber-50/50 border-amber-200' : 'bg-white border-slate-200'
              }`}>
                <div>
                  <span className={`text-xs font-bold uppercase tracking-wider block ${
                    ownerKpis.varianceAlerts.count > 0 ? 'text-amber-700' : 'text-slate-500'
                  }`}>Variance Alerts</span>
                  <p className={`text-2xl font-black mt-1 ${
                    ownerKpis.varianceAlerts.count > 0 ? 'text-amber-800' : 'text-slate-900'
                  }`}>{ownerKpis.varianceAlerts.count}</p>
                </div>
                <p className="text-xs text-slate-500 font-medium mt-2">&gt; 3.00% tolerance</p>
              </div>

              {/* 6. Outstanding */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
                <div>
                  <span className="text-xs font-bold text-red-700 uppercase tracking-wider block">Outstanding</span>
                  <p className="text-xl font-black text-red-800 mt-1">₹{ownerKpis.outstandingDues.totalOutstanding.toFixed(0)}</p>
                </div>
                <p className="text-xs text-slate-500 font-medium mt-2">{ownerKpis.outstandingDues.invoiceCount} invoices due</p>
              </div>

              {/* 7. Today's Collections */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
                <div>
                  <span className="text-xs font-bold text-indigo-700 uppercase tracking-wider block">Collections</span>
                  <p className="text-xl font-black text-indigo-800 mt-1">₹{ownerKpis.todayCollections.totalAmount.toFixed(0)}</p>
                </div>
                <p className="text-xs text-slate-500 font-medium mt-2">{ownerKpis.todayCollections.count} payments today</p>
              </div>
            </div>

            {/* Alert Feeds: Raw Materials & Production Variances */}
            {(ownerKpis.rawMaterialAlerts.count > 0 || ownerKpis.varianceAlerts.count > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                {/* Low Stock Callout */}
                {ownerKpis.rawMaterialAlerts.count > 0 && (
                  <div className="bg-white border border-red-200 rounded-xl p-4 shadow-sm">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-red-600 font-bold text-sm">⚠️ Raw Material Low Stock Warning</span>
                    </div>
                    <div className="space-y-1.5 text-xs">
                      {ownerKpis.rawMaterialAlerts.alerts.map((a) => (
                        <div key={a.id} className="flex justify-between items-center py-1 border-b border-slate-100">
                          <span className="font-semibold text-slate-800">{a.name} ({a.code})</span>
                          <span className="font-mono text-red-600 font-bold">
                            {a.currentStock.toString()} {a.baseUnit} (Reorder: {a.reorderLevel.toString()})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Variance Callout */}
                {ownerKpis.varianceAlerts.count > 0 && (
                  <div className="bg-white border border-amber-200 rounded-xl p-4 shadow-sm">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-amber-600 font-bold text-sm">⚡ Production Variance Alerts</span>
                    </div>
                    <div className="space-y-1.5 text-xs">
                      {ownerKpis.varianceAlerts.alerts.map((v) => (
                        <div key={v.id} className="flex justify-between items-center py-1 border-b border-slate-100">
                          <span className="font-semibold text-slate-800">
                            {v.runNumber} — {v.metricType}
                          </span>
                          <span className={`font-mono font-bold ${v.severity === 'CRITICAL' ? 'text-red-600' : 'text-amber-600'}`}>
                            {v.variancePercent.toString()}% ({v.severity})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        <div className="mb-6">
          <h2 className="text-xl font-bold text-slate-900">Role Workspace: {user.role}</h2>
          <p className="text-sm text-slate-600">
            Available workflows authorized for your security role.
          </p>
        </div>

        {visibleNav.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-lg mx-auto">
            <div className="text-3xl mb-3">⏳</div>
            <h3 className="text-lg font-bold text-slate-800">Workflows in Development</h3>
            <p className="text-sm text-slate-600 mt-2">
              Workflows for the <span className="font-semibold">{user.role}</span> role (e.g. Salesman Order Entry & Tracking) are scheduled for Stage C.
            </p>
            <p className="text-xs text-slate-400 mt-3">Check back once the sales loop milestone is deployed.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visibleNav.map((item, idx) => (
              <div
                key={idx}
                className="bg-white rounded-lg border border-slate-200 p-5 shadow-sm hover:shadow transition flex flex-col justify-between"
              >
                <div>
                  <span className="inline-block px-2 py-0.5 text-xs font-semibold rounded bg-slate-100 text-slate-600 mb-2">
                    {item.tag}
                  </span>
                  <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
                  <p className="mt-1 text-sm text-slate-600">{item.desc}</p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100">
                  <Link
                    href={item.href}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 flex items-center"
                  >
                    Open workflow &rarr;
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
