import { useEffect, useRef } from "react";
import { WINDOW_MS } from "../services/ecgBuffer.js";
import { traceRange } from "../services/trace.js";

// Fits the visible samples, so that a weak or strong signal fills the chart.
function draw(ctx, width, height, buffer) {
  const [low, high] = traceRange(buffer.batches.filter((batch) => !batch.leadOff));
  const endMs = Math.max(WINDOW_MS, buffer.endMs);
  const startMs = endMs - WINDOW_MS;
  const x = (tMs) => ((tMs - startMs) / WINDOW_MS) * width;
  const y = (value) => height - ((value - low) / (high - low)) * height;

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, width, height);

  // One vertical line every 0.2 s, brighter on each second.
  for (let t = Math.ceil(startMs / 200) * 200; t <= endMs; t += 200) {
    ctx.fillStyle = t % 1000 === 0 ? "#334155" : "#1e293b";
    ctx.fillRect(Math.round(x(t)), 0, 1, height);
  }
  ctx.fillStyle = "#1e293b";
  for (let line = 1; line < 8; line++) ctx.fillRect(0, Math.round((line * height) / 8), width, 1);

  // Shade every stretch without usable signal and break the trace there.
  ctx.fillStyle = "rgba(251, 191, 36, 0.28)";
  for (const span of buffer.unusableSpans()) {
    ctx.fillRect(x(span.startMs), 0, x(span.endMs) - x(span.startMs), height);
  }
  ctx.strokeStyle = "#2dd4bf";
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  ctx.beginPath();
  let penDown = false;
  for (const batch of buffer.batches) {
    if (batch.leadOff || batch.startMs > batch.gapStartMs) penDown = false;
    if (batch.leadOff) continue;
    batch.samples.forEach((value, i) => {
      const px = x(batch.startMs + i * batch.stepMs);
      if (penDown) ctx.lineTo(px, y(value));
      else ctx.moveTo(px, y(value));
      penDown = true;
    });
  }
  ctx.stroke();
}

export default function EcgLiveChart({ buffer, description }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    let drawnVersion = null;
    let frame;

    const observer = new ResizeObserver(() => {
      const scale = window.devicePixelRatio || 1;
      canvas.width = Math.round(canvas.clientWidth * scale);
      canvas.height = Math.round(canvas.clientHeight * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      drawnVersion = null;
    });
    observer.observe(canvas);

    function paint() {
      if (buffer.current.version !== drawnVersion) {
        drawnVersion = buffer.current.version;
        draw(ctx, canvas.clientWidth, canvas.clientHeight, buffer.current);
      }
      frame = requestAnimationFrame(paint);
    }
    frame = requestAnimationFrame(paint);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [buffer]);

  return (
    <figure>
      <canvas ref={canvasRef} role="img" aria-label={description} className="block h-72 w-full rounded-lg" />
      <figcaption className="mt-2 flex flex-wrap justify-between gap-x-6 gap-y-1 text-sm text-ink-muted">
        <span>Last 10 seconds, brighter lines 1 second apart</span>
        <span>
          <span aria-hidden="true" className="mr-1.5 inline-block size-3 rounded-sm bg-amber-400 align-[-1px]" />
          Shaded: no usable signal
        </span>
      </figcaption>
    </figure>
  );
}
