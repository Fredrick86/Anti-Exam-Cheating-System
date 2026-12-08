import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode } from 'lucide-react';

interface QrCodeImageProps {
  value: string;
  size?: number;
  label?: string;
}

export function QrCodeImage({ value, size = 140, label }: QrCodeImageProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 2,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDataUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-400"
      >
        <QrCode className="h-8 w-8" />
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt={label ? `QR code for ${label}` : `QR code for ${value}`}
      width={size}
      height={size}
      referrerPolicy="no-referrer"
      className="rounded-lg border border-slate-700 bg-white p-1"
    />
  );
}
