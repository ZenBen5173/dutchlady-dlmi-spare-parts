"use client";
import { LiquidMetal } from "@paper-design/shaders-react";

/** The moving metal rim from the component library's Liquid Metal. It fills its `relative` parent; the parent's padding is the part you see. */
export default function MetalRim({ speed = 0.4 }: { speed?: number }) {
  return (
    <LiquidMetal
      colorBack="#7d8fd6"
      colorTint="#ffffff"
      speed={speed}
      repetition={4}
      distortion={0.15}
      softness={0}
      shiftRed={0.3}
      shiftBlue={-0.3}
      angle={45}
      shape="none"
      scale={1}
      fit="cover"
      className="absolute inset-0 opacity-70 dark:opacity-100"
      style={{ width: "100%", height: "100%" }}
    />
  );
}
