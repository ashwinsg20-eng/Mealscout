import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

export default function PriceHistoryChart({ observations }) {
  const data = observations.map((o) => ({ date: new Date(o.observedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), price: o.basePricePaise / 100 }));
  return (
    <div className="h-72 w-full text-ms-ink" role="img" aria-label="Price history chart">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 10, right: 16, bottom: 0, left: -8 }}>
          <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.12} />
          <XAxis dataKey="date" tick={{ fontSize: 13, fill: 'currentColor' }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fontSize: 13, fill: 'currentColor' }} axisLine={false} tickLine={false} tickFormatter={(v) => `₹${v}`} domain={['dataMin - 20', 'dataMax + 20']} />
          <Tooltip formatter={(v) => [`₹${v}`, 'Item price']} />
          <Line type="stepAfter" dataKey="price" stroke="#FF641E" strokeWidth={3} dot={false} activeDot={{ r: 6 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
