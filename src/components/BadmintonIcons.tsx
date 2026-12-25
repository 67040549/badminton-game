interface IconProps {
  className?: string;
}

export function ShuttleIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M11 19L5 6L11.5 9L16 3L20.5 9L27 6L21 19H11Z"
        fill="currentColor"
        fillOpacity="0.92"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <rect x="10.5" y="18.5" width="11" height="3.2" rx="1" fill="#F59E0B" />
      <path
        d="M11 21.7C11 25.2 13.2 28 16 28C18.8 28 21 25.2 21 21.7H11Z"
        fill="#FFFFFF"
        stroke="currentColor"
        strokeWidth="1.4"
      />
    </svg>
  );
}

export function RacketIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <ellipse
        cx="19.5"
        cy="12.5"
        rx="7.5"
        ry="9.5"
        transform="rotate(42 19.5 12.5)"
        stroke="currentColor"
        strokeWidth="2.4"
      />
      <path
        d="M15.5 7.5L24 16M18 5.5L26 13.5M14 11L21 18"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeOpacity="0.6"
      />
      <path
        d="M23.5 7.5L15 16M25.5 10L17.5 18"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeOpacity="0.6"
      />
      <path
        d="M12.5 19.5L8.2 23.8"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M8.8 23.2L4.8 27.2"
        stroke="#F59E0B"
        strokeWidth="4.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
