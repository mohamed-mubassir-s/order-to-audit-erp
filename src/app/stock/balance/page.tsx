import { redirect } from 'next/navigation';

export default function StockBalanceRedirectPage() {
  redirect('/production/stock-summary');
}
