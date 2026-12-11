interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = 'h-9 w-9' }: BrandLogoProps) {
  return (
    <div
      className={`btn-3d-primary inline-flex items-center justify-center rounded-xl text-white ${className}`}
      role="img"
      aria-label="Vaakya"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-5 w-5 drop-shadow-xs"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 3l7 7-8.5 8.5L4 20l1.5-6.5L14 5" />
        <path d="M12 12l-2 2" />
        <path d="M18.5 3.5l2 2" />
      </svg>
    </div>
  );
}
