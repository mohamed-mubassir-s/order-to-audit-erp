export function getFinancialYear(date: Date = new Date()): string {
  // India Financial Year: 1 April to 31 March
  const kolkataDate = new Date(date.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const year = kolkataDate.getFullYear();
  const month = kolkataDate.getMonth(); // 0 is January, 3 is April
  const startYear = month >= 3 ? year : year - 1;
  const endYear = startYear + 1;
  const startStr = (startYear % 100).toString().padStart(2, '0');
  const endStr = (endYear % 100).toString().padStart(2, '0');
  return `${startStr}-${endStr}`;
}
