export const WARDS = [
  { id: 'R/N', name: 'Dahisar', pop: 4.3, col: 0, row: 0 },
  { id: 'R/C', name: 'Borivali', pop: 5.6, col: 0, row: 1 },
  { id: 'R/S', name: 'Kandivali', pop: 6.9, col: 0, row: 2 },
  { id: 'P/N', name: 'Malad', pop: 9.4, col: 0, row: 3 },
  { id: 'P/S', name: 'Goregaon', pop: 4.6, col: 1, row: 3 },
  { id: 'K/W', name: 'Andheri West', pop: 7.5, col: 0, row: 4 },
  { id: 'K/E', name: 'Andheri East', pop: 8.2, col: 1, row: 4 },
  { id: 'H/W', name: 'Bandra West', pop: 3.1, col: 0, row: 5 },
  { id: 'H/E', name: 'Bandra East', pop: 5.6, col: 1, row: 5 },
  { id: 'T', name: 'Mulund', pop: 3.4, col: 3, row: 0 },
  { id: 'S', name: 'Bhandup, Powai', pop: 7.4, col: 3, row: 1 },
  { id: 'N', name: 'Ghatkopar', pop: 6.2, col: 3, row: 2 },
  { id: 'L', name: 'Kurla', pop: 9.0, col: 2, row: 3 },
  { id: 'M/E', name: 'Govandi, Mankhurd', pop: 8.1, col: 3, row: 3 },
  { id: 'M/W', name: 'Chembur', pop: 4.1, col: 2, row: 4 },
  { id: 'G/N', name: 'Dadar, Dharavi', pop: 6.0, col: 1, row: 6 },
  { id: 'F/N', name: 'Matunga, Sion', pop: 5.3, col: 2, row: 5 },
  { id: 'G/S', name: 'Worli', pop: 3.8, col: 0, row: 6 },
  { id: 'F/S', name: 'Parel, Sewri', pop: 3.6, col: 2, row: 6 },
  { id: 'D', name: 'Malabar Hill', pop: 3.8, col: 0, row: 7 },
  { id: 'E', name: 'Byculla', pop: 3.9, col: 1, row: 7 },
  { id: 'C', name: 'Marine Lines', pop: 1.7, col: 0, row: 8 },
  { id: 'B', name: 'Dongri', pop: 1.3, col: 1, row: 8 },
  { id: 'A', name: 'Colaba, Fort', pop: 1.9, col: 0, row: 9 }
];

export const WARD_IDS = WARDS.map(w => w.id);
export const wardById = id => WARDS.find(w => w.id === id) || null;
