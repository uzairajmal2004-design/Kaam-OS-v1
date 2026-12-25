type BrandMarkProps = {
  size?: number;
  className?: string;
};

export default function BrandMark({ size = 40, className }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="aashi-brand-gradient" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor="#18A08A" />
          <stop offset="0.55" stopColor="#0F6B5C" />
          <stop offset="1" stopColor="#0A4640" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="12" fill="url(#aashi-brand-gradient)" />
      <circle cx="30" cy="9" r="7" fill="white" fillOpacity="0.08" />
      <path
        d="M11.5 29 20 10.5 28.5 29"
        stroke="white"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M15.3 22.6h9.4" stroke="white" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="30.5" cy="8.5" r="2" fill="white" fillOpacity="0.9" />
    </svg>
  );
}
