/** The pawn of the brand: one grain, two halves, four squares, as on the first squares of Sessa's board. */
export const Logo = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="14 8 36 50" role="img" aria-label="Sessa Chess">
    <path className="one" fill="var(--logo-gold)" d="M32 9.800C33.200 9.800 34 10.200 35 10.900C40 14.500 43 18.300 43 22.300C43 27.800 38.400 32 32 32C25.600 32 21 27.800 21 22.300C21 18.300 24 14.500 29 10.900C30 10.200 30.800 9.800 32 9.800Z" />
    <g className="two">
      <path fill="var(--logo-dark)" d="M24 34H32V46H18C22 42.800 24 39 24 34Z" />
      <path fill="var(--logo-light)" d="M40 34H32V46H46C42 42.800 40 39 40 34Z" />
    </g>
    <g className="four">
      <path fill="var(--logo-light)" d="M18 48H24V56H17C16.400 56 16 55.600 16 55V50C16 48.900 16.900 48 18 48ZM32 48H40V56H32Z" />
      <path fill="var(--logo-dark)" d="M24 48H32V56H24ZM40 48H46C47.100 48 48 48.900 48 50V55C48 55.600 47.600 56 47 56H40Z" />
    </g>
  </svg>
)

/** A grain of wheat, for what adds up day by day. */
export const Grain = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path fill="currentColor" d="M12 1.500C13 1.500 13.700 2 14.300 2.600C17.800 6.200 20 10 20 14.200C20 19.300 16.700 22.500 12 22.500C7.300 22.500 4 19.300 4 14.200C4 10 6.200 6.200 9.700 2.600C10.300 2 11 1.500 12 1.500Z" />
    <path fill="none" stroke="var(--grain-line)" strokeWidth="1.700" strokeLinecap="round" d="M12 7C12.700 11 12.700 14.500 12 18.500" />
  </svg>
)
