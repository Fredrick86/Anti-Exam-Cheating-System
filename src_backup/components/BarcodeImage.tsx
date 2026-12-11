import { useEffect, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { Barcode } from 'lucide-react';

interface BarcodeImageProps {
  value: string;
  height?: number;
  label?: string;
}

export function BarcodeImage({ value, height = 56, label }: BarcodeImageProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    try {
      const canvas = document.createElement('canvas');
      JsBarcode(canvas, value, {
        format: 'CODE128',
        lineColor: '#0f172a',
        background: '#ffffff',
        width: 2,
        height,
        displayValue: true,
        font: 'JetBrains Mono, monospace',
        fontSize: 12,
        margin: 8,
      });
      setDataUrl(canvas.toDataURL('image/png'));
    } catch {
      setDataUrl(null);
    }
  }, [value, height]);

  if (!dataUrl) {
    return (
      <div className="flex h-20 w-full items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-400">
        <Barcode className="h-7 w-7" />
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt={label ? `1D ID barcode for ${label}` : `1D barcode for ${value}`}
      referrerPolicy="no-referrer"
      className="max-h-24 w-auto rounded-md border border-slate-300 bg-white px-2 py-1"
    />
  );
}
