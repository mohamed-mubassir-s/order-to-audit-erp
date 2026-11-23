import { redirect } from 'next/navigation';

export default function ProductionNewRedirectPage() {
  redirect('/production/start-run');
}
