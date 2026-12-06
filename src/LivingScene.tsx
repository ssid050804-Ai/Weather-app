import { useEffect, useRef, useState } from "react";
import {
  conditionFor,
  sceneFor,
  type WeatherData,
  type SceneOverride,
} from "./weather";
import "./living-scene.css";

export function LivingScene({
  data,
  scene,
  paused = false,
}: {
  data: WeatherData | null;
  scene: SceneOverride;
  paused?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    container = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const path = sceneFor(data, scene),
    season = path.split("/").pop()?.split(".")[0] || "spring";
  const kind =
    scene === "auto"
      ? conditionFor(data?.current.weathercode).kind
      : scene === "rain"
        ? "rain"
        : "clear";
  const rain = season === "rain",
    snow = season === "winter",
    wind = Math.min(2.2, Math.max(0.35, (data?.current.windspeed ?? 8) / 18));
  useEffect(() => {
    const node = container.current;
    if (!node) return;
    const observer = new IntersectionObserver(([e]) =>
      setVisible(e.isIntersecting),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const el = canvas.current,
      ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    let w = 0,
      h = 0,
      frame = 0,
      last = 0,
      time = 0;
    const resize = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      w = r.width;
      h = r.height;
      const d = Math.min(devicePixelRatio || 1, 2);
      el.width = w * d;
      el.height = h * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
    });
    resize.observe(el);
    const random = (n: number) => {
      const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
      return v - Math.floor(v);
    };
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (document.hidden || !w || !h) return;
      time += dt;
      ctx.clearRect(0, 0, w, h);
      const count = rain ? 130 : snow ? 75 : season === "summer" ? 20 : 32;
      for (let i = 0; i < count; i++) {
        const depth = 0.3 + random(i + 90) * 0.7;
        const y =
          (((random(i + 1) +
            time * (rain ? 0.65 : snow ? 0.065 : 0.035) * depth) %
            1.15) -
            0.1) *
          h;
        const x =
          ((random(i + 40) +
            time * (rain ? -0.065 : 0.014) * wind * depth +
            100) %
            1) *
            w +
          Math.sin(time * 0.7 + i) * (rain ? 0 : 12);
        ctx.globalAlpha = rain ? 0.15 + depth * 0.25 : 0.22 + depth * 0.45;
        if (rain) {
          ctx.strokeStyle = "#e2edf3";
          ctx.lineWidth = depth;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - 6 * wind * depth, y + 23 * depth);
          ctx.stroke();
        } else if (snow || season === "summer") {
          ctx.fillStyle = snow ? "#fff" : "#fff2b9";
          ctx.beginPath();
          ctx.arc(x, y, (snow ? 2.7 : 1.5) * depth, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(time * (0.5 + depth) + i);
          ctx.fillStyle =
            season === "spring"
              ? ["#ffd5e8", "#fff0f3", "#efb8d1"][i % 3]
              : ["#e6a34b", "#b95726", "#edbe63"][i % 3];
          ctx.beginPath();
          ctx.ellipse(
            0,
            0,
            4.5 * depth,
            2.2 * depth * (0.4 + Math.abs(Math.sin(time + i))),
            0,
            0,
            Math.PI * 2,
          );
          ctx.fill();
          ctx.restore();
        }
      }
      if (!snow)
        for (let i = 0; i < 90; i++) {
          const x = random(i + 400) * w,
            len = (10 + random(i + 600) * 26) * Math.min(w / 800, 1.5),
            sway = Math.sin(time * 1.5 + x * 0.02) * 6 * wind;
          ctx.globalAlpha = 0.25;
          ctx.strokeStyle =
            season === "autumn" ? "#a2824a" : rain ? "#49694e" : "#8a9e56";
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(x, h + 2);
          ctx.quadraticCurveTo(
            x + sway * 0.2,
            h - len * 0.6,
            x + sway + 3,
            h - len,
          );
          ctx.stroke();
        }
      ctx.globalAlpha = 1;
    };
    if (!paused && visible) frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      ctx.clearRect(0, 0, el.width, el.height);
    };
  }, [paused, visible, rain, snow, season, wind]);
  return (
    <div
      ref={container}
      aria-hidden="true"
      className={`living-atmosphere atmosphere-${season} ${kind === "fog" ? "extra-mist" : ""} ${paused || !visible ? "motion-paused" : ""}`}
      style={
        {
          "--wind-duration": `${8 / Math.sqrt(wind)}s`,
          "--cloud-duration": `${85 / Math.sqrt(wind)}s`,
        } as React.CSSProperties
      }
    >
      <div className="foliage-layer">
        <img src={path} alt="" width="1672" height="941" />
      </div>
      <div className="sky-cloud cloud-near" />
      <div className="sky-cloud cloud-far" />
      <div className="fog fog-back" />
      <div className="fog fog-front" />
      <div className="sunlight" />
      <div className="lake-shimmer" />
      <canvas ref={canvas} />
    </div>
  );
}
