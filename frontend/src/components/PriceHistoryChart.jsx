import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

export default function PriceHistoryChart({ observations }) {
  const data = observations.map((o) => ({ date: new Date(o.observedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), price: o.basePricePaise / 100 }));
  return (
    <div className="h-64 w-full" role="img" aria-label="Price history chart">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 10, right: 16, bottom: 0, left: -8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
          <XAxis dataKey="date" tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `₹${v}`} domain={['dataMin - 20', 'dataMax + 20']} />
          <Tooltip formatter={(v) => [`₹${v}`, 'Item price']} />
          <Line type="stepAfter" dataKey="price" stroke="#F97316" strokeWidth={2} dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
