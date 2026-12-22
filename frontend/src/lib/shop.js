export const orderTypes = [
  'Đơn Thường',
  'Ship Hộ / Login',
  'Chuyển xu không ghép trận',
];

export const servers = [
  {
    id: 'stable',
    name: 'Server 1 - Ổn Định',
    price: 5500,
    unit: 'M',
    threads: 18,
  },
  { id: 'az3', name: 'Server 2 - AZ3 Nor', price: 5000, unit: 'M' },
  { id: 'awm', name: 'Ship Đạn AWM', price: 1500, unit: 'v' },
];

export const formatMoney = (amount) => amount.toLocaleString('vi-VN') + 'đ';

export const initialTransactions = [
  {
    id: 'SX-1042',
    date: '2026-12-19T14:20:00',
    type: orderTypes[0],
    server: servers[0].name,
    quantity: 20,
    unit: 'M',
    total: 110000,
    status: 'Hoàn tất',
  },
  {
    id: 'SX-1041',
    date: '2026-12-18T09:15:00',
    type: orderTypes[0],
    server: servers[1].name,
    quantity: 12,
    unit: 'M',
    total: 60000,
    status: 'Đã hủy',
  },
  {
    id: 'SX-1040',
    date: '2026-12-17T16:45:00',
    type: orderTypes[2],
    server: servers[0].name,
    quantity: 8,
    unit: 'M',
    total: 44000,
    status: 'Hoàn tất',
  },
];
