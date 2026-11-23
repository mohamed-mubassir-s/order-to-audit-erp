import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Order-to-Audit System',
  description: 'Modular Order-to-Audit system for small food manufacturing',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased font-sans">{children}</body>
    </html>
  );
}
