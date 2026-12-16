export function CarDrawing({ className = '' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 640 250" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="car-glow" x1="100" y1="70" x2="540" y2="230">
          <stop stopColor="#b7e7cf" />
          <stop offset="1" stopColor="#527e77" />
        </linearGradient>
      </defs>
      <path d="M26 216h580M58 226h462" stroke="currentColor" opacity=".15" />
      <path
        d="m63 165 26-47 99-20 68-63h136l81 65 93 23 24 48-10 23h-44M168 194h264M73 194H52v-29h29"
        stroke="url(#car-glow)"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="m207 95 58-48h115l62 48H207Zm93-48v48m-77 12-10 61m182-62 12 62M96 124l-10 25h34m391-28 15 26h-28M238 119h29m103 0h26"
        stroke="currentColor"
        strokeWidth="2"
        opacity=".55"
      />
      <circle cx="126" cy="187" r="39" fill="#153d41" stroke="url(#car-glow)" strokeWidth="3" />
      <circle cx="126" cy="187" r="23" stroke="currentColor" opacity=".5" />
      <circle cx="126" cy="187" r="7" stroke="currentColor" opacity=".5" />
      <circle cx="475" cy="187" r="39" fill="#153d41" stroke="url(#car-glow)" strokeWidth="3" />
      <circle cx="475" cy="187" r="23" stroke="currentColor" opacity=".5" />
      <circle cx="475" cy="187" r="7" stroke="currentColor" opacity=".5" />
      <path d="M123 148v-21m351-17V82M215 66V21" stroke="currentColor" opacity=".18" />
      <circle cx="474" cy="79" r="4" stroke="currentColor" opacity=".4" />
      <circle cx="215" cy="17" r="4" stroke="currentColor" opacity=".4" />
    </svg>
  );
}
