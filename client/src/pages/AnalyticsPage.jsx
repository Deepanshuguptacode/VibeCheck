import { useEffect, useState } from 'react';
import { dashboardAPI } from '../services/api';
import { LoadingSpinner, SeverityBadge } from '../components/ui';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  PieChart,
  Pie,
  Legend,
} from 'recharts';

const RISK_COLORS = {
  low: '#22c55e',
  medium: '#f59e0b',
  high: '#f97316',
  critical: '#ef4444',
};

export default function AnalyticsPage() {
  const [tab, setTab] = useState('mood'); // mood, flows, risk
  const [moodTrends, setMoodTrends] = useState([]);
  const [flowData, setFlowData] = useState([]);
  const [riskScores, setRiskScores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(30);

  useEffect(() => {
    loadData();
  }, [tab, days]);

  const loadData = async () => {
    setLoading(true);
    try {
      if (tab === 'mood') {
        const res = await dashboardAPI.getMoodTrends({ days });
        setMoodTrends(res.data?.trends || []);
      } else if (tab === 'flows') {
        const res = await dashboardAPI.getFlowAnalytics();
        setFlowData(res.data?.flows || []);
      } else if (tab === 'risk') {
        const res = await dashboardAPI.getRiskScores();
        setRiskScores(res.data?.scores || []);
      }
    } catch (err) {
      console.error('Analytics load error:', err);
    } finally {
      setLoading(false);
    }
  };

  const TABS = [
    { key: 'mood', label: 'Mood Trends' },
    { key: 'flows', label: 'Flow Analytics' },
    { key: 'risk', label: 'Risk Scores' },
  ];

  const FLOW_COLORS = ['#0ea5e9', '#a855f7', '#f59e0b', '#22c55e', '#ec4899'];

  const moodChartData = moodTrends.map((d) => ({
    date: d._id || d.date || '',
    avg: parseFloat((d.avgMood || d.avg || 0).toFixed(2)),
    count: d.count || 0,
  }));

  // Risk score distribution for chart
  const riskBuckets = { low: 0, medium: 0, high: 0, critical: 0 };
  riskScores.forEach((s) => {
    const level = s.riskLevel || 'low';
    riskBuckets[level] = (riskBuckets[level] || 0) + 1;
  });
  const riskDistData = Object.entries(riskBuckets).map(([name, value]) => ({
    name: name.charAt(0).toUpperCase() + name.slice(1),
    value,
    fill: RISK_COLORS[name],
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Analytics</h1>
        <p className="text-gray-500 text-sm mt-1">Deep dive into student wellbeing data</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              tab === t.key
                ? 'bg-primary-100 text-primary-700'
                : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
        {loading ? (
          <LoadingSpinner />
        ) : tab === 'mood' ? (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-gray-700">
                Average Mood Score Over Time
              </h3>
              <select
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
                className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 focus:ring-2 focus:ring-primary-500 outline-none"
              >
                <option value={7}>7 days</option>
                <option value={14}>14 days</option>
                <option value={30}>30 days</option>
                <option value={60}>60 days</option>
              </select>
            </div>
            {moodChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={400}>
                <LineChart data={moodChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 10]} tick={{ fontSize: 11 }} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      return (
                        <div className="bg-white border border-gray-200 shadow-lg rounded-lg px-4 py-2 text-sm">
                          <p className="font-medium">{payload[0].payload.date}</p>
                          <p className="text-primary-600">
                            Avg: {payload[0].value}
                          </p>
                          <p className="text-gray-500">
                            Entries: {payload[0].payload.count}
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="avg"
                    stroke="#0ea5e9"
                    strokeWidth={2}
                    dot={{ r: 4, fill: '#0ea5e9' }}
                    name="Avg Mood"
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[400px] flex items-center justify-center text-gray-400">
                No mood data available for this period
              </div>
            )}
          </div>
        ) : tab === 'flows' ? (
          <div>
            <h3 className="text-sm font-semibold text-gray-700 mb-4">
              Flow Engagement Summary
            </h3>
            {flowData.length > 0 ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <ResponsiveContainer width="100%" height={350}>
                  <BarChart data={flowData.map((f) => ({ name: f._id || f.name, total: f.count || f.total || 0, completed: f.completed || 0 }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="total" fill="#0ea5e9" name="Started" />
                    <Bar dataKey="completed" fill="#22c55e" name="Completed" />
                  </BarChart>
                </ResponsiveContainer>

                <div className="space-y-4">
                  <h4 className="text-sm font-medium text-gray-600">Flow Completion Rates</h4>
                  {flowData.map((f, i) => {
                    const total = f.count || f.total || 1;
                    const completed = f.completed || 0;
                    const rate = Math.round((completed / total) * 100);
                    return (
                      <div key={i}>
                        <div className="flex justify-between text-sm mb-1">
                          <span className="text-gray-700">{f._id || f.name}</span>
                          <span className="text-gray-500">{rate}%</span>
                        </div>
                        <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${rate}%`,
                              backgroundColor: FLOW_COLORS[i % FLOW_COLORS.length],
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="h-[350px] flex items-center justify-center text-gray-400">
                No flow data available
              </div>
            )}
          </div>
        ) : (
          /* Risk tab */
          <div>
            <h3 className="text-sm font-semibold text-gray-700 mb-4">
              Risk Score Distribution
            </h3>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ResponsiveContainer width="100%" height={350}>
                <PieChart>
                  <Pie
                    data={riskDistData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={110}
                    paddingAngle={2}
                    dataKey="value"
                    label={({ name, value }) => `${name}: ${value}`}
                  >
                    {riskDistData.map((entry, i) => (
                      <Cell key={i} fill={entry.fill} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>

              {/* Top risk users */}
              <div>
                <h4 className="text-sm font-medium text-gray-600 mb-3">
                  Highest Risk Users
                </h4>
                <div className="space-y-2 max-h-[320px] overflow-y-auto">
                  {riskScores
                    .sort((a, b) => (b.riskScore || 0) - (a.riskScore || 0))
                    .slice(0, 15)
                    .map((u, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
                      >
                        <div>
                          <span className="text-sm text-gray-700 font-medium">
                            {u.anonymizedId?.slice(0, 10) || `User ${i + 1}`}
                          </span>
                          <p className="text-xs text-gray-500">
                            Score: {(u.riskScore || 0).toFixed(1)}
                          </p>
                        </div>
                        <SeverityBadge severity={u.riskLevel || 'low'} />
                      </div>
                    ))}
                  {riskScores.length === 0 && (
                    <p className="text-gray-400 text-sm text-center py-8">
                      No risk scores computed yet
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
