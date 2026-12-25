export function DarkroomBackdrop() {
  return (
    <>
      <div aria-hidden="true" className="gp-ambient-center" />
      <div aria-hidden="true" className="gp-ambient-fresnel" />
      <div aria-hidden="true" className="gp-ambient-tungsten" />
      <div aria-hidden="true" className="gp-ambient-backlight" />
      <div aria-hidden="true" className="gp-ambient-vignette" />
      <div aria-hidden="true" className="gp-ambient-edges" />

      <svg aria-hidden="true" className="gp-silver-grain">
        <filter id="gp-silver-grain-filter">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.68"
            numOctaves="3"
            stitchTiles="stitch"
          />
          <feColorMatrix type="saturate" values="0" />
          <feComponentTransfer>
            <feFuncR type="linear" slope="2.4" intercept="-0.72" />
            <feFuncG type="linear" slope="2.4" intercept="-0.72" />
            <feFuncB type="linear" slope="2.4" intercept="-0.72" />
          </feComponentTransfer>
        </filter>
        <rect width="100%" height="100%" filter="url(#gp-silver-grain-filter)" />
      </svg>
    </>
  );
}
