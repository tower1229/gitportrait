export function measureSky(page: HTMLElement, horizon: HTMLElement, plate: HTMLElement) {
  const stage = plate.getBoundingClientRect(),
    area = horizon.getBoundingClientRect();
  const hero = page.querySelector("h1")?.getBoundingClientRect();
  const button = page.querySelector(".gp-scene-toggle")?.getBoundingClientRect();
  if (!hero || !button || stage.width <= 0 || area.width <= 0) return null;
  const w = area.width,
    s = stage.width / 2430;
  const view = window.innerWidth || w;
  const phone = view <= 740,
    narrow = view < 460,
    tablet = view > 740 && view <= 1110;
  const starUnit = Math.min(1.82, Math.max(0.72, 0.72 / s));
  const root = page.closest(".gp-shell") || page;
  const outer = narrow ? 17 : phone ? 30 : tablet ? 46 : Math.max(58, w * 0.105);
  const bound = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
  let end = Math.min(
    area.right - outer,
    stage.left + (narrow ? 2200 : phone ? 2160 : tablet ? 2080 : 1980) * s,
  );
  let left = Math.max(
    hero.right + (narrow ? 15 : phone ? 23 : w * 0.031),
    stage.left + (narrow ? 1660 : phone ? 1560 : 1370) * s,
  );
  let high = Math.max(area.top + (phone ? 74 : 96), stage.top + 100 * s);
  let floor = stage.top + (narrow ? 313 : phone ? 342 : 410) * s;
  if (phone && view > 620) {
    end = Math.min(end, button.left - 20);
    high = Math.max(area.top + 84, stage.top + 144 * s);
  } else if (phone) high = Math.max(high, button.bottom + 7, stage.top + 128 * s);
  if (tablet && hero.top - area.top > 156) {
    left = Math.max(area.left + w * 0.49, stage.left + 1465 * s);
    high = area.top + 79;
    floor = Math.min(hero.top - 22, stage.top + 309 * s);
  } else if (!phone) {
    end = Math.min(area.right - 35, Math.max(end, left + Math.min(230, w * 0.23)));
    if (end - left < 130) {
      left = Math.max(area.left + w * 0.58, hero.right + 18);
      end = area.right - 24;
    }
    high = Math.max(area.top + 93, stage.top + 140 * s);
    floor = Math.max(floor, high + 83);
  }
  const width = (end - left) / s,
    h = bound((floor - high) / s, 54, 184);
  const compact = end - left < 146;
  const guideBox = {
    left: (left - stage.left) / s,
    width,
    y: (floor - stage.top) / s,
    h,
    compact,
    pad: Math.min(width * 0.022, 13),
  };
  // Reserve a pocket of dark sky for the name. The chart on a card stays wide.
  let x0 = left,
    x1 = end,
    top = floor - h * s,
    bottom = floor;
  if (tablet && area.right - hero.right > 163) {
    x0 = Math.max(hero.right + 22, area.left + 0.51 * w);
    x1 = area.right - Math.max(30, w * 0.056);
    top = area.top + 87;
    bottom = stage.top + 357 * s;
  } else if (phone && !narrow && view <= 620) {
    bottom = stage.top + 377 * s;
    top = button.bottom + 9;
  }
  const nameBox = {
    left: (x0 - stage.left) / s,
    top: (top - stage.top) / s,
    width: (x1 - x0) / s,
    height: (bottom - top) / s,
  };
  const shade = Array.from(
    root.querySelectorAll(
      ".gp-home-lead h1,.gp-home-copy,.gp-field,.gp-home-mark,.gp-scene-toggle,.gp-wordmark,.gp-menu-tools",
    ),
  )
    .map((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width) return null;
      const right = el.classList.contains("gp-home-mark")
        ? Math.min(r.left + 151, r.right)
        : r.right;
      return [
        (r.left - stage.left - 10) / s,
        (r.top - stage.top - 16) / s,
        (right - stage.left + 10) / s,
        (r.bottom - stage.top + 9) / s,
      ];
    })
    .filter((r) => r !== null);
  return {
    small: phone,
    starUnit,
    scale: s,
    guideBox,
    nameBox,
    hasRoom: nameBox.width * s >= 42 && nameBox.height * s >= 22,
    unblocked(x: number, y: number) {
      let weight = 1;
      for (const [x0, y0, x1, y1] of shade) {
        const dx = Math.max(0, x0 - x, x - x1),
          dy = Math.max(0, y0 - y, y - y1);
        weight = Math.min(weight, ((dx * dx + dy * dy) * s * s) / 784);
      }
      return weight;
    },
  };
}
export type SkyView = NonNullable<ReturnType<typeof measureSky>>;
export type Frame = SkyView & { mx: number; my: number; quiet: number; strength: number };
