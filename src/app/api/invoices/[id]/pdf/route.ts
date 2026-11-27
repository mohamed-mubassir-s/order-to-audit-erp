import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/server/db';
import { getCurrentUser } from '@/server/auth/currentUser';
import { generateInvoicePdf } from '@/server/services/pdfService';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const invoice = await prisma.invoice.findUnique({
    where: { id },
    include: { lines: true, customer: true },
  });

  if (!invoice) {
    return new NextResponse('Invoice not found', { status: 404 });
  }

  if (user.role === 'SALESMAN') {
    const order = await prisma.order.findUnique({
      where: { id: invoice.orderId },
    });
    if (!order || order.salesmanId !== user.id) {
      return new NextResponse('Forbidden', { status: 403 });
    }
  }

  const pdfBuffer = await generateInvoicePdf(invoice);

  return new Response(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${invoice.invoiceNumber.replace(/\//g, '_')}.pdf"`,
      'Content-Length': pdfBuffer.length.toString(),
    },
  });
}
