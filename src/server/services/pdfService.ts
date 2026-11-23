import PDFDocument from 'pdfkit';
import { Invoice, InvoiceLine } from '@prisma/client';
import { numberToWordsIndian } from '../../domain/numberToWords';

export interface InvoiceWithLines extends Invoice {
  lines: InvoiceLine[];
}

export function getWhatsAppShareLink(invoice: Invoice): string {
  const phone = invoice.buyerPhone ? invoice.buyerPhone.replace(/[^0-9]/g, '') : '';
  const message = `Hello ${invoice.buyerName}, your Tax Invoice ${invoice.invoiceNumber} for Rs. ${Number(invoice.grandTotal).toFixed(2)} has been generated. Thank you for your business!`;
  const encoded = encodeURIComponent(message);
  return phone.length >= 10
    ? `https://wa.me/91${phone.slice(-10)}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export async function generateInvoicePdf(invoice: InvoiceWithLines): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 40, size: 'A4' });
      const chunks: Buffer[] = [];

      doc.on('data', (chunk) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => reject(err));

      // Title & Header
      doc.fontSize(18).font('Helvetica-Bold').text('TAX INVOICE', { align: 'center' });
      doc.moveDown(0.5);

      // Metadata Bar
      doc.fontSize(10).font('Helvetica-Bold');
      doc.text(`Invoice No: ${invoice.invoiceNumber}`, { continued: true });
      doc.text(`Date: ${new Date(invoice.invoiceDate).toLocaleDateString('en-IN')}`, { align: 'right' });
      doc.text(`Place of Supply: State Code ${invoice.placeOfSupplyStateCode}`, { continued: true });
      doc.text(`Reverse Charge: No`, { align: 'right' });
      doc.moveDown(0.8);

      // Draw dividing line
      doc.strokeColor('#cccccc').lineWidth(1).moveTo(40, doc.y).lineTo(555, doc.y).stroke();
      doc.moveDown(0.8);

      // Seller & Buyer Details Columns
      const startY = doc.y;
      doc.fontSize(10).font('Helvetica-Bold').text('Seller Details (Supplier):', 40, startY);
      doc.font('Helvetica').fontSize(9);
      doc.text(invoice.sellerName, 40, doc.y + 2);
      doc.text(invoice.sellerAddress, 40, doc.y);
      doc.text(`State: ${invoice.sellerState} (Code: ${invoice.sellerStateCode})`, 40, doc.y);
      doc.text(`GSTIN: ${invoice.sellerGstin}`, 40, doc.y);
      doc.text(`Phone: ${invoice.sellerPhone}`, 40, doc.y);

      doc.fontSize(10).font('Helvetica-Bold').text('Buyer Details (Recipient):', 300, startY);
      doc.font('Helvetica').fontSize(9);
      doc.text(invoice.buyerName, 300, doc.y + 2);
      doc.text(invoice.buyerAddress, 300, doc.y);
      doc.text(`State: ${invoice.buyerState} (Code: ${invoice.buyerStateCode})`, 300, doc.y);
      doc.text(`GSTIN: ${invoice.buyerGstin || 'URP (Unregistered)'}`, 300, doc.y);
      doc.text(`Phone: ${invoice.buyerPhone}`, 300, doc.y);

      doc.moveDown(2);
      const tableTop = Math.max(doc.y, startY + 80);

      // Table Header
      doc.strokeColor('#333333').lineWidth(1).moveTo(40, tableTop).lineTo(555, tableTop).stroke();
      doc.font('Helvetica-Bold').fontSize(8);
      let colY = tableTop + 4;
      doc.text('#', 42, colY);
      doc.text('Description', 58, colY);
      doc.text('HSN', 180, colY);
      doc.text('Qty', 220, colY);
      doc.text('Rate', 260, colY);
      doc.text('Taxable', 305, colY);
      if (invoice.isInterState) {
        doc.text('IGST', 375, colY);
      } else {
        doc.text('CGST', 360, colY);
        doc.text('SGST', 415, colY);
      }
      doc.text('Total', 485, colY);

      doc.strokeColor('#333333').lineWidth(1).moveTo(40, colY + 12).lineTo(555, colY + 12).stroke();

      // Lines
      let lineY = colY + 16;
      doc.font('Helvetica').fontSize(8);
      invoice.lines.forEach((line, idx) => {
        doc.text(String(idx + 1), 42, lineY);
        doc.text(`${line.productName} (${line.sku})`, 58, lineY, { width: 115 });
        doc.text(line.hsn, 180, lineY);
        doc.text(Number(line.quantity).toString(), 220, lineY);
        doc.text(Number(line.unitPrice).toFixed(2), 260, lineY);
        doc.text(Number(line.taxableValue).toFixed(2), 305, lineY);

        if (invoice.isInterState) {
          doc.text(`${Number(line.igstRate)}%: ${Number(line.igstAmount).toFixed(2)}`, 375, lineY);
        } else {
          doc.text(`${Number(line.cgstRate)}%: ${Number(line.cgstAmount).toFixed(2)}`, 360, lineY);
          doc.text(`${Number(line.sgstRate)}%: ${Number(line.sgstAmount).toFixed(2)}`, 415, lineY);
        }
        doc.text(Number(line.lineTotal).toFixed(2), 485, lineY);

        lineY += 20;
      });

      doc.strokeColor('#cccccc').lineWidth(1).moveTo(40, lineY).lineTo(555, lineY).stroke();
      lineY += 8;

      // Summary Totals
      doc.font('Helvetica-Bold').fontSize(9);
      doc.text('Total Taxable Value:', 320, lineY);
      doc.text(`Rs. ${Number(invoice.totalTaxable).toFixed(2)}`, 460, lineY, { align: 'right', width: 90 });
      lineY += 14;

      if (invoice.isInterState) {
        doc.text('Integrated Tax (IGST):', 320, lineY);
        doc.text(`Rs. ${Number(invoice.igstAmount).toFixed(2)}`, 460, lineY, { align: 'right', width: 90 });
        lineY += 14;
      } else {
        doc.text('Central Tax (CGST):', 320, lineY);
        doc.text(`Rs. ${Number(invoice.cgstAmount).toFixed(2)}`, 460, lineY, { align: 'right', width: 90 });
        lineY += 14;
        doc.text('State Tax (SGST):', 320, lineY);
        doc.text(`Rs. ${Number(invoice.sgstAmount).toFixed(2)}`, 460, lineY, { align: 'right', width: 90 });
        lineY += 14;
      }

      doc.strokeColor('#333333').lineWidth(1).moveTo(320, lineY).lineTo(555, lineY).stroke();
      lineY += 6;

      doc.fontSize(11).font('Helvetica-Bold');
      doc.text('Grand Total:', 320, lineY);
      doc.text(`Rs. ${Number(invoice.grandTotal).toFixed(2)}`, 460, lineY, { align: 'right', width: 90 });
      lineY += 22;

      // Amount in words
      doc.fontSize(9).font('Helvetica-Oblique');
      doc.text(`Amount in Words: ${numberToWordsIndian(invoice.grandTotal.toString())}`, 40, lineY);
      lineY += 30;

      // Footer Declaration
      doc.fontSize(8).font('Helvetica');
      doc.text('Declaration: We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.', 40, lineY, { width: 300 });
      doc.font('Helvetica-Bold').text(`For ${invoice.sellerName}`, 420, lineY);
      doc.moveDown(3);
      doc.font('Helvetica').text('Authorized Signatory', 420, doc.y);

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}
