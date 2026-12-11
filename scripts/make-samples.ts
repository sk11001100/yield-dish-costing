// Writes the Excel sample price list in public/samples (the CSV sample is written by hand).
// Run with: bun scripts/make-samples.ts
import ExcelJS from 'exceljs'

const rows: [string, string, string, number][] = [
  ['BW-112', 'Beef Ribeye, Boneless, Choice', '12 lb', 219.0],
  ['BW-118', 'Beef Short Rib, Bone-In, 3 Bone', '20 lb', 207.8],
  ['BW-150', 'Ground Beef 80/20, Fresh', '10 lb', 62.4],
  ['BW-310', 'Bacon, Thick Cut, Applewood', '15 lb', 84.0],
  ['BW-205', 'Pork Shoulder, Boneless', '18 lb', 61.2],
]

const wb = new ExcelJS.Workbook()
wb.creator = 'Bellwether Meats'
const ws = wb.addWorksheet('Price list')
ws.addRow(['Bellwether Meats · Price list effective December 14, 2026'])
ws.getRow(1).font = { bold: true, size: 13 }
ws.addRow([])
ws.addRow(['Product Code', 'Description', 'Pack Size', 'Case Price'])
ws.getRow(3).font = { bold: true }
for (const r of rows) ws.addRow(r)
ws.getColumn(1).width = 14
ws.getColumn(2).width = 36
ws.getColumn(3).width = 12
ws.getColumn(4).width = 12
ws.getColumn(4).numFmt = '"$"#,##0.00'
await wb.xlsx.writeFile('public/samples/bellwether-meats-2026-12-14.xlsx')
console.log('wrote public/samples/bellwether-meats-2026-12-14.xlsx')
