/** Letras pesadas que flutuam sobre uma base, com três rastros. Desenhadas à mão: não dependem de fonte. */
export const LETTERS = [
  'M44 0H104V74L82 100H14L0 84V60H32V70H70V28H44Z',
  'M146 0H206L234 100H199L194 82H158L153 100H118ZM170 26L163 58H189L182 26Z',
  'M268 0H344V29H284L278 35V65L284 71H344V100H266L246 82V18Z',
  'M360 0H448V28H392V37H436V63H392V72H448V100H360Z',
];
export function Logo({ className, mono }: { className?: string; mono?: string }) {
  return (
    <svg className={className} viewBox="-62 -6 556 146" role="img" aria-label="JACE">
      <g transform="skewX(-13) translate(28 0)">
        <g fill={mono ?? '#F4F6F0'}>{LETTERS.map((d) => <path key={d} d={d} fillRule="evenodd" />)}</g>
        <path d="M-20 111H448V122H-20Z" fill={mono ?? '#FFD21F'} />
        <path d="M-52 111H-28V122H-52Z" fill={mono ?? '#FFD21F'} />
        <path d="M30 126H300V132H30Z" fill={mono ?? '#00A86B'} />
        <path d="M6 126H22V132H6Z" fill={mono ?? '#00A86B'} />
        <path d="M120 136H230V139.5H120Z" fill={mono ?? '#1F4BFF'} />
      </g>
    </svg>
  );
}
