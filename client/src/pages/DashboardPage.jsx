import { useEffect, useState } from 'react';
import { dashboardAPI } from '../services/api';
import { StatCard, LoadingSpinner, SeverityBadge } from '../components/ui';
import {
  Users,
  UserCheck,
  AlertTriangle,
  TrendingUp,
  Activity,
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  Legend,
} from 'recharts';
import { format, subDays } from 'date-fns';

const RISK_COLORS = {
  low: '#22c55e',
  medium: '#f59e0b',
  high: '#f97316',
  critical: '#ef4444',
};

export default function DashboardPage() {
  const [overview, setOverview] = useState(null);
  const [moodTrends, setMoodTrends] = useState([]);
  const [flowAnalytics, setFlowAnalytics] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadDashboard();
  }, []);

  const loadDashboard = async () => {
    try {
      const [overviewRes, moodRes, flowRes] = await Promise.all([
        dashboardAPI.getOverview(),
        dashboardAPI.getMoodTrends({ days: 14 }),
        dashboardAPI.getFlowAnalytics(),
      ]);
      setOverview(overviewRes.data);
      setMoodTrends(overviewRes.data?.moodTrends || moodRes.data?.trends || []);
      setFlowAnalytics(overviewRes.data?.flowAnalytics || flowRes.data?.flows || []);
    } catch (err) {
      console.error('Dashboard load error:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <LoadingSpinner />;

  const stats = overview || {};
  const riskDist = stats.riskDistribution || {};
  const riskData = Object.entries(riskDist).map(([name, value]) => ({
    name: name.charAt(0).toUpperCase() + name.slice(1),
    value,
    fill: RISK_COLORS[name] || '#94a3b8',
  }));

  // Process mood trend data for chart
  const moodChartData = (Array.isArray(moodTrends) ? moodTrends : []).map((d) => ({
    date: d._id || d.date || '',
    avg: parseFloat((d.avgMood || d.avg || 0).toFixed(2)),
    count: d.count || 0,
  }));

  // Process flow analytics for pie chart
  const flowData = (Array.isArray(flowAnalytics) ? flowAnalytics : []).map((f) => ({
    name: f._id || f.name || 'Unknown',
    value: f.count || f.value || 0,
  }));
  const FLOW_COLORS = ['#0ea5e9', '#a855f7', '#f59e0b', '#22c55e', '#ec4899'];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-gray-500 text-sm mt-1">Overview of VibeCheck system</p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Users"
          value={stats.totalUsers ?? '-'}
          icon={Users}
          color="primary"
          subtitle="Registered students"
        />
        <StatCard
          title="Active (7d)"
          value={stats.activeUsers ?? '-'}
          icon={UserCheck}
          color="green"
          subtitle="Sent a message this week"
        />
        <StatCard
          title="Open Crises"
          value={stats.openCrises ?? '-'}
          icon={AlertTriangle}
          color="red"
          subtitle="Pending review"
        />
        <StatCard
          title="Avg Mood"
          value={stats.avgMood != null ? stats.avgMood.toFixed(1) : '-'}
          icon={TrendingUp}
          color="accent"
          subtitle="Last 7 days"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Mood Trend Line Chart */}
        <div className="lg:col-span-2 bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-sm font-semibold text-gray-700 mb-4 flex items-center gap-2">
            <Activity className="w-4 h-4" /> Mood Trend (14 days)
          </h3>
          {moodChartData.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={moodChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 10]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="avg"
                  stroke="#0ea5e9"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  name="Avg Mood"
                />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[280px] flex items-center justify-center text-gray-400 text-sm">
              No mood data yet
            </div>
          )}
        </div>

        {/* Risk Distribution */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">Risk Distribution</h3>
          {riskData.length > 0 ? (
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie
                  data={riskData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={90}
                  paddingAngle={2}
                  dataKey="value"
                  label={({ name, value }) => `${name}: ${value}`}
                >
                  {riskData.map((entry, i) => (
                    <Cell key={i} fill={entry.fill} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[280px] flex items-center justify-center text-gray-400 text-sm">
              No risk data yet
            </div>
          )}
        </div>
      </div>

      {/* Second Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Flow Distribution */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">Flow Usage</h3>
          {flowData.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={flowData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="value" name="Sessions">
                  {flowData.map((_, i) => (
                    <Cell key={i} fill={FLOW_COLORS[i % FLOW_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[260px] flex items-center justify-center text-gray-400 text-sm">
              No flow data yet
            </div>
          )}
        </div>

        {/* Recent Crisis Alerts */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">Recent Crisis Alerts</h3>
          {(stats.recentCrises || []).length > 0 ? (
            <div className="space-y-3 max-h-[260px] overflow-y-auto">
              {stats.recentCrises.map((alert) => (
                <div
                  key={alert._id}
                  className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
                >
                  <div>
                    <SeverityBadge severity={alert.severity} />
                    <p className="text-xs text-gray-500 mt-1">
                      {alert.triggerType} — {format(new Date(alert.createdAt), 'MMM d, HH:mm')}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium px-2 py-1 rounded-full ${
                      alert.status === 'resolved'
                        ? 'bg-green-100 text-green-700'
                        : alert.status === 'acknowledged'
                        ? 'bg-yellow-100 text-yellow-700'
                        : 'bg-red-100 text-red-700'
                    }`}
                  >
                    {alert.status}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="h-[260px] flex items-center justify-center text-gray-400 text-sm">
              No crisis alerts
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
