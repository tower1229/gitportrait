import { FEATURED_DEVELOPERS } from "@/shared/types/profile";
import alpine from "../../assets/alpine.webp";
import skyline from "../../assets/skyline.webp";
import temple from "../../assets/temple.webp";
import signal from "../../assets/signal.webp";

export const featured = FEATURED_DEVELOPERS.map((item, i) => ({
  ...item,
  src: { torvalds: alpine, antfu: skyline, yyx990803: temple, sindresorhus: signal }[item.login],
  x: ["74%", "74%", "58%", "62%"][i],
  index: String(i + 1).padStart(2, "0"),
}));
