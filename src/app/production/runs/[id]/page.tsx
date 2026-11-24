import { redirect } from 'next/navigation';

export default async function RunDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/production/runs/${id}/variances`);
}
