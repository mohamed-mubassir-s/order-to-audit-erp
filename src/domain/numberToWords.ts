const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function convertLessThanThousand(n: number): string {
  let str = '';
  if (n >= 100) {
    str += ONES[Math.floor(n / 100)] + ' Hundred ';
    n %= 100;
  }
  if (n >= 20) {
    str += TENS[Math.floor(n / 10)] + ' ';
    n %= 10;
  }
  if (n > 0) {
    str += ONES[n] + ' ';
  }
  return str.trim();
}

/**
 * Converts a numeric amount into Indian Rupee words (Lakhs, Crores format).
 * E.g. 7875 -> "Seven Thousand Eight Hundred Seventy Five Rupees Only"
 */
export function numberToWordsIndian(amount: number | string): string {
  const num = Math.floor(Number(amount));
  if (num === 0) return 'Zero Rupees Only';

  let remaining = num;
  let words = '';

  const crores = Math.floor(remaining / 10000000);
  remaining %= 10000000;

  const lakhs = Math.floor(remaining / 100000);
  remaining %= 100000;

  const thousands = Math.floor(remaining / 1000);
  remaining %= 1000;

  if (crores > 0) {
    words += convertLessThanThousand(crores) + ' Crore ';
  }
  if (lakhs > 0) {
    words += convertLessThanThousand(lakhs) + ' Lakh ';
  }
  if (thousands > 0) {
    words += convertLessThanThousand(thousands) + ' Thousand ';
  }
  if (remaining > 0) {
    words += convertLessThanThousand(remaining) + ' ';
  }

  return words.trim() + ' Rupees Only';
}
