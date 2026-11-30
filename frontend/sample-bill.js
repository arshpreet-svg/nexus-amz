const BILLS = {
  gastro: [['Electral Powder 21.8g', 4, 22.0], ['Zinconia 20mg Tab', 10, 3.1], ['O2 Tablet', 10, 9.8], ['Econorm Sachet 250mg', 4, 21.5]],
  dengue: [['Caripill Tablet', 15, 13.9], ['Dolo 650 Tablet', 15, 2.0], ['Electral Powder 21.8g', 2, 22.0]],
  lepto: [['Doxy-1 L-DR Forte Cap', 10, 12.6], ['Dolo 650 Tablet', 15, 2.0], ['Pantocid 40mg Tab', 10, 11.2]],
  fever: [['Crocin Advance 500mg', 15, 2.1], ['Sinarest Tablet', 10, 5.4], ['Ascoril LS Syrup 100ml', 1, 118.0]]
};

export function sampleFor(syndrome) {
  return BILLS[syndrome] || BILLS.fever;
}

export function sampleText(syndrome) {
  return sampleFor(syndrome).map(r => r[0]).join('\n');
}

export function drawSampleBill(syndrome, ward) {
  const rows = sampleFor(syndrome);
  const c = document.createElement('canvas');
  c.width = 900; c.height = 1180;
  const g = c.getContext('2d');
  g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#111';
  g.textBaseline = 'top';
  let y = 60;
  const line = (txt, x, font, align = 'left') => { g.font = font; g.textAlign = align; g.fillText(txt, x, y); };
  line('SHREE SAI MEDICAL & GENERAL STORES', 450, 'bold 34px Arial', 'center'); y += 50;
  line(`Shop 4, Station Road, Mumbai  ·  Ward ${ward}`, 450, '24px Arial', 'center'); y += 36;
  line('DL No. MH-MZ5-123456  ·  GSTIN 27ABCDE1234F1Z5', 450, '22px Arial', 'center'); y += 54;
  g.fillRect(60, y, 780, 3); y += 20;
  const today = new Date();
  line(`Bill No: 2026/${String(today.getTime()).slice(-5)}`, 60, '24px Arial');
  line(`Date: ${today.toLocaleDateString('en-IN')}`, 840, '24px Arial', 'right'); y += 50;
  line('Item', 60, 'bold 26px Arial'); line('Qty', 600, 'bold 26px Arial', 'right'); line('Rate', 720, 'bold 26px Arial', 'right'); line('Amount', 840, 'bold 26px Arial', 'right'); y += 40;
  g.fillRect(60, y, 780, 2); y += 22;
  let total = 0;
  for (const [name, qty, rate] of rows) {
    const amt = qty * rate; total += amt;
    line(name, 60, '27px Arial'); line(String(qty), 600, '27px Arial', 'right'); line(rate.toFixed(2), 720, '27px Arial', 'right'); line(amt.toFixed(2), 840, '27px Arial', 'right');
    y += 52;
  }
  y += 10; g.fillRect(60, y, 780, 2); y += 24;
  line('Total Rs.', 600, 'bold 28px Arial', 'right'); line(total.toFixed(2), 840, 'bold 28px Arial', 'right'); y += 70;
  line('Get well soon. Medicines once sold will not be taken back.', 450, 'italic 22px Arial', 'center');
  return c;
}
