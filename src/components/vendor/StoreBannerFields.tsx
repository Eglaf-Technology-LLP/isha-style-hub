import { useEffect, useState } from "react";
import { Label } from "@/components/ui/label";
import { SingleImageDropzone } from "@/components/ImageDropzone";

// The two store banners (client, 30 Nov 2026): a wide one for computers and
// tablets (vendors.banner_url) and one for phones and the app
// (vendors.mobile_banner_url). Used in Store settings and in Admin > Vendors
// > Branding, so both say the same sizes. StorePage.tsx shows them: the
// phone banner box there is exactly 3:2, so a 1080 x 720 photo is not cut.
const STORE_BANNER_SIZES = {
  desktop: { width: 2400, height: 600 },
  phone: { width: 1080, height: 720 },
} as const;

type BannerSize = (typeof STORE_BANNER_SIZES)[keyof typeof STORE_BANNER_SIZES];

export function StoreBannerFields({
  bannerUrl,
  mobileBannerUrl,
  onBannerChange,
  onMobileBannerChange,
}: {
  bannerUrl: string | null;
  mobileBannerUrl: string | null;
  onBannerChange: (url: string | null) => void;
  onMobileBannerChange: (url: string | null) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <BannerField
        label="Computer & tablet banner"
        size={STORE_BANNER_SIZES.desktop}
        hint="A wide strip across the top of the store page. Keep text and faces in the middle: the edges can be trimmed on some screens."
        value={bannerUrl}
        onChange={onBannerChange}
      />
      <BannerField
        label="Phone & app banner (optional)"
        size={STORE_BANNER_SIZES.phone}
        hint="Shown on phones and in the app. Keep text away from the bottom-left corner, where the logo sits. If left empty, phones show the computer banner."
        value={mobileBannerUrl}
        onChange={onMobileBannerChange}
      />
    </div>
  );
}

function BannerField({
  label,
  size,
  hint,
  value,
  onChange,
}: {
  label: string;
  size: BannerSize;
  hint: string;
  value: string | null;
  onChange: (url: string | null) => void;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <p className="text-xs text-muted-foreground">
        <span className="font-medium text-foreground">
          {size.width} x {size.height} px
        </span>{" "}
        · {hint}
      </p>
      <SingleImageDropzone folder="vendor-uploads" value={value} onChange={onChange} />
      <BannerSizeNote url={value} size={size} />
    </div>
  );
}

// The preview above is a small square, so say it when the photo is far
// from the banner's shape (it will be cut to fit) or much smaller than it
// (it will look soft).
function BannerSizeNote({ url, size }: { url: string | null; size: BannerSize }) {
  const [photo, setPhoto] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    setPhoto(null);
    if (!url) return;
    let current = true;
    const img = new Image();
    img.onload = () => current && setPhoto({ width: img.naturalWidth, height: img.naturalHeight });
    img.src = url;
    return () => {
      current = false;
    };
  }, [url]);

  if (!photo || !photo.width || !photo.height) return null;
  const otherShape = Math.abs(photo.width / photo.height / (size.width / size.height) - 1) > 0.1;
  const tooSmall = photo.width < size.width / 2;
  if (!otherShape && !tooSmall) return null;
  return (
    <p className="text-xs text-amber-700">
      This photo is {photo.width} x {photo.height} px.
      {otherShape && ` It is a different shape from ${size.width} x ${size.height}, so part of it will be cut off.`}
      {tooSmall && " It is small for this banner and may look blurry."}
    </p>
  );
}
