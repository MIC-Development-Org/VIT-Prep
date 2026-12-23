"use client";

import { motion } from "framer-motion";

interface MicHexLogoProps {
  className?: string;
  animate?: boolean;
}

export function MicHexLogo({
  className = "w-8 h-8",
  animate = false,
}: MicHexLogoProps) {
  const Wrapper = animate ? motion.div : "div";
  const motionProps = animate
    ? {
        animate: { y: [-3, 3, -3] },
        transition: { duration: 3.8, repeat: Infinity, ease: "easeInOut" as const },
      }
    : {};

  return (
    <Wrapper
      {...motionProps}
      className={`inline-flex items-center justify-center shrink-0 ${className}`}
    >
      <svg
        viewBox="0 0 120 112"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
        aria-label="Microsoft Innovations Club Logo"
      >
        <defs>
          {/* Top Hexagon: Warm Gold -> Olive-Gold */}
          <linearGradient id="micHexTop" x1="35%" y1="15%" x2="75%" y2="85%">
            <stop offset="0%" stopColor="#D9B200" />
            <stop offset="68%" stopColor="#C4A600" />
            <stop offset="100%" stopColor="#7C9A1E" />
          </linearGradient>

          {/* Left Hexagon: Deep Red-Orange -> Bright Amber-Orange */}
          <linearGradient id="micHexLeft" x1="20%" y1="65%" x2="85%" y2="25%">
            <stop offset="0%" stopColor="#E64100" />
            <stop offset="60%" stopColor="#F05A00" />
            <stop offset="100%" stopColor="#F58200" />
          </linearGradient>

          {/* Right Hexagon: Sky-Azure -> Deep Cobalt Blue */}
          <linearGradient id="micHexRight" x1="15%" y1="25%" x2="85%" y2="75%">
            <stop offset="0%" stopColor="#007AD9" />
            <stop offset="55%" stopColor="#0066BE" />
            <stop offset="100%" stopColor="#004C97" />
          </linearGradient>

          {/* Bottom Hexagon: Forest Green -> Deep Teal-Green */}
          <linearGradient id="micHexBottom" x1="20%" y1="60%" x2="85%" y2="35%">
            <stop offset="0%" stopColor="#266B22" />
            <stop offset="65%" stopColor="#1D662A" />
            <stop offset="100%" stopColor="#0D5E4B" />
          </linearGradient>
        </defs>

        {/* Top Flat-Topped Hexagon (Yellow-Gold) */}
        <path
          d="M 51 8 H 69 Q 71 8 72 9.8 L 81 25.2 Q 82 27 81 28.8 L 72 44.2 Q 71 46 69 46 H 51 Q 49 46 48 44.2 L 39 28.8 Q 38 27 39 25.2 L 48 9.8 Q 49 8 51 8 Z"
          fill="url(#micHexTop)"
        />

        {/* Left Flat-Topped Hexagon (Red-Orange) */}
        <path
          d="M 15 37 H 33 Q 35 37 36 38.8 L 45 54.2 Q 46 56 45 57.8 L 36 73.2 Q 35 75 33 75 H 15 Q 13 75 12 73.2 L 3 57.8 Q 2 56 3 54.2 L 12 38.8 Q 13 37 15 37 Z"
          fill="url(#micHexLeft)"
        />

        {/* Right Flat-Topped Hexagon (Cobalt Blue) */}
        <path
          d="M 87 37 H 105 Q 107 37 108 38.8 L 117 54.2 Q 118 56 117 57.8 L 108 73.2 Q 107 75 105 75 H 87 Q 85 75 84 73.2 L 75 57.8 Q 74 56 75 54.2 L 84 38.8 Q 85 37 87 37 Z"
          fill="url(#micHexRight)"
        />

        {/* Bottom Flat-Topped Hexagon (Forest Green) */}
        <path
          d="M 51 66 H 69 Q 71 66 72 67.8 L 81 83.2 Q 82 85 81 86.8 L 72 102.2 Q 71 104 69 104 H 51 Q 49 104 48 102.2 L 39 86.8 Q 38 85 39 83.2 L 48 67.8 Q 49 66 51 66 Z"
          fill="url(#micHexBottom)"
        />
      </svg>
    </Wrapper>
  );
}

export default MicHexLogo;