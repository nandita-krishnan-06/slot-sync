import QRCode from "qrcode";

/**
 * A QR code for a link, drawn as SVG on the server (decision D9): no QR
 * service sees the link and no extra JavaScript reaches the browser. The
 * link itself is always shown next to it, so the image only needs a short
 * description.
 */
export async function QrCode({
  value,
  label,
  size = 192,
}: {
  value: string;
  label: string;
  size?: number;
}) {
  const svg = await QRCode.toString(value, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 2,
  });
  return (
    // eslint-disable-next-line @next/next/no-img-element -- an inline data URL, nothing to optimise
    <img
      src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`}
      alt={label}
      width={size}
      height={size}
      data-testid="qr-code"
      className="rounded-control border border-line bg-white p-2"
    />
  );
}
