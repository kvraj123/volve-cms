import * as React from 'react';
import { useFetchClient } from '@strapi/strapi/admin';

const tile = {
  flex: 1, padding: '18px 14px', borderRadius: '8px',
  background: 'rgba(201,162,75,0.08)', border: '1px solid rgba(201,162,75,0.25)', textAlign: 'center',
};
const num = { fontSize: '26px', fontWeight: 700, color: '#9c7530', lineHeight: 1.1 };
const lbl = { fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1px', color: '#8a8a8a', marginTop: '6px' };

export default function StatsWidget() {
  const { get } = useFetchClient();
  const [s, setS] = React.useState(null);

  React.useEffect(() => {
    (async () => {
      try {
        const orders = await get('/content-manager/collection-types/api::order.order', {
          params: { pageSize: 100, sort: 'createdAt:desc' },
        });
        const users = await get('/content-manager/collection-types/plugin::users-permissions.user', {
          params: { pageSize: 1 },
        });
        const results = orders?.data?.results || [];
        const totalOrders = orders?.data?.pagination?.total ?? results.length;
        const revenue = results.reduce((a, r) => a + (Number(r.total) || 0), 0);
        const totalUsers = users?.data?.pagination?.total ?? 0;
        setS({ totalOrders, revenue, totalUsers });
      } catch (e) {
        setS({ err: true });
      }
    })();
  }, []);

  if (!s) return React.createElement('div', { style: { padding: 16, color: '#888' } }, 'Loading…');
  if (s.err) return React.createElement('div', { style: { padding: 16, color: '#c0563f' } }, 'Could not load stats.');

  return React.createElement(
    'div',
    { style: { display: 'flex', gap: '12px', padding: '12px' } },
    React.createElement('div', { style: tile },
      React.createElement('div', { style: num }, String(s.totalOrders)),
      React.createElement('div', { style: lbl }, 'Bookings')),
    React.createElement('div', { style: tile },
      React.createElement('div', { style: num }, '₹' + s.revenue.toLocaleString('en-IN')),
      React.createElement('div', { style: lbl }, 'Revenue')),
    React.createElement('div', { style: tile },
      React.createElement('div', { style: num }, String(s.totalUsers)),
      React.createElement('div', { style: lbl }, 'Customers'))
  );
}
