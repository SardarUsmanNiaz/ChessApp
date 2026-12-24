/** Four squares of a board, and the pawn that has just stepped onto one. */
export const Logo = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 64 64" role="img" aria-label="Tabiya">
    <rect width="64" height="64" rx="15" fill="#2c4f47" />
    <path d="M32 0h17a15 15 0 0 1 15 15v17H32zM0 32h32v32H15A15 15 0 0 1 0 49z" fill="#e9e2cb" />
    <path d="M32 9.5a9 9 0 0 1 5.6 16.05c2 .5 3.4 1.6 3.4 3.05 0 1.5-1.5 2.6-3.7 3.1.5 7 3 11.2 7.3 14.7 1.6 1.3 2.4 2.8 2.4 4.7v2.4c0 .9-.7 1.5-1.5 1.5h-27c-.8 0-1.5-.6-1.5-1.5v-2.4c0-1.900.8-3.400 2.400-4.700 4.300-3.500 6.800-7.700 7.300-14.700-2.200-.5-3.700-1.600-3.700-3.100 0-1.450 1.400-2.550 3.400-3.050A9 9 0 0 1 32 9.500z" fill="#e2b974" stroke="#1b1209" strokeWidth="2.6" strokeLinejoin="round" />
  </svg>
)
